import logging
import time
from pathlib import Path as FilePath
from typing import Annotated, Any, Literal
from uuid import UUID

from fastapi import APIRouter, File, Form, Path, UploadFile
from fastapi.concurrency import run_in_threadpool

from app.api.deps import AppSettings, Db, Worker
from app.core.errors import Problem
from app.schemas.confirmation import ConfirmationLink, ConfirmationLinkCreate, ConfirmationStatus
from app.schemas.interpretation import (
    InterpretTextRequest,
    InterpretTextResponse,
    TranscriptResponse,
)
from app.schemas.stage1 import (
    EvidenceAttachResult,
    ExpenseCaptureCreate,
    ImportResult,
    IncomeStreamCreate,
    IncomeStreamView,
    MovementCaptureCreate,
    ReceivableView,
    ServiceCreate,
    ServiceView,
    SimpleCaptureResult,
    Template,
    WorkCaptureCreate,
    WorkCaptureResult,
    WorkPaymentCreate,
)
from app.services import financial_history, stage1, stage1_confirmations, stage1_imports
from app.services.ai_interpretation import interpret_text
from app.services.local_asr import MAX_AUDIO_BYTES, transcribe_audio
from app.services.service_matching import match_service

_voice_log = logging.getLogger("kanakku.voice")

router = APIRouter(prefix="/stage1", tags=["Stage 1 capture"])
StreamId = Annotated[UUID, Path()]


@router.get("/occupation-templates", response_model=list[Template])
def get_templates(db: Db) -> list[Template]:
    return stage1.templates(db)


@router.get("/income-streams", response_model=list[IncomeStreamView])
def get_income_streams(db: Db, worker: Worker) -> list[IncomeStreamView]:
    return stage1.list_income_streams(db, worker)


@router.post("/income-streams", response_model=IncomeStreamView, status_code=201)
def add_income_stream(body: IncomeStreamCreate, db: Db, worker: Worker) -> IncomeStreamView:
    return stage1.create_income_stream(db, worker, body)


@router.get("/income-streams/{stream}/services", response_model=list[ServiceView])
def get_services(stream: StreamId, db: Db, worker: Worker) -> list[ServiceView]:
    if db.execute(
        "select 1 from income_streams where worker_id = %s and id = %s and archived_at is null",
        (worker, stream),
    ).fetchone() is None:
        raise Problem(404, "STREAM_NOT_FOUND", "Income stream not found.")
    return [service for service in stage1.list_services(db, worker) if service.income_stream_id == stream]


@router.post("/income-streams/{stream}/services", response_model=ServiceView, status_code=201)
def add_service(
    stream: StreamId, body: ServiceCreate, db: Db, worker: Worker
) -> ServiceView:
    return stage1.create_service(db, worker, stream, body)


@router.post("/captures/work", response_model=WorkCaptureResult, status_code=201)
def save_work_capture(body: WorkCaptureCreate, db: Db, worker: Worker) -> WorkCaptureResult:
    return stage1.create_work_capture(db, worker, body)


@router.post("/captures/expense", response_model=SimpleCaptureResult, status_code=201)
def save_expense(body: ExpenseCaptureCreate, db: Db, worker: Worker) -> SimpleCaptureResult:
    return stage1.create_expense(db, worker, body)


@router.post("/captures/movement", response_model=SimpleCaptureResult, status_code=201)
def save_movement(body: MovementCaptureCreate, db: Db, worker: Worker) -> SimpleCaptureResult:
    return stage1.create_movement(db, worker, body)


@router.post("/interpret/text", response_model=InterpretTextResponse)
async def interpret_text_candidate(
    body: InterpretTextRequest, db: Db, worker: Worker, settings: AppSettings
) -> InterpretTextResponse:
    if body.income_stream_id is not None and db.execute(
        "select 1 from income_streams where worker_id = %s and id = %s and archived_at is null",
        (worker, body.income_stream_id),
    ).fetchone() is None:
        raise Problem(404, "STREAM_NOT_FOUND", "Income stream not found.")
    started = time.perf_counter()
    candidate, provider, fallback, raw_model_candidate, validation_issues, model_used = await interpret_text(body.text, settings)
    if settings.is_development:
        _voice_log.info(
            "interpretation_complete provider=%s model=%s fallback=%s issues=%d latency_ms=%d",
            provider, model_used or "none", fallback or "none", len(validation_issues),
            round((time.perf_counter() - started) * 1000),
        )
    candidate.service_id = None
    candidate.service_id_origin = None
    if body.income_stream_id is not None and candidate.work_description:
        rows = db.execute(
            """select id, label, aliases from worker_services
               where worker_id = %s and income_stream_id = %s order by id""",
            (worker, body.income_stream_id),
        ).fetchall()
        candidate.service_id, match_kind = match_service(
            candidate.work_description, [(row[0], row[1], row[2]) for row in rows]
        )
        if candidate.service_id:
            candidate.service_id_origin = "EXTRACTED"
            candidate.unresolved_fields = [field for field in candidate.unresolved_fields if field != "service"]
        elif match_kind == "AMBIGUOUS":
            candidate.conflicting_fields = list(dict.fromkeys(candidate.conflicting_fields + ["service"]))
            candidate.clarification_candidates.append("Choose which matching service you mean.")
        elif "service" not in candidate.unresolved_fields:
            candidate.unresolved_fields.append("service")
    elif body.income_stream_id is not None and "service" not in candidate.unresolved_fields:
        candidate.unresolved_fields.append("service")
    safe_intents = {"record_work", "record_work_and_payment", "record_receivable", "record_advance"}
    return InterpretTextResponse(
        candidate=candidate,
        raw_model_candidate=raw_model_candidate,
        validation_issues=validation_issues,
        model_used=model_used,
        safe_for_work_capture=(
            candidate.intent in safe_intents
            and not validation_issues
            and not candidate.conflicting_fields
        ),
        provider=provider,
        fallback_reason=fallback,
    )


@router.post("/voice/transcribe", response_model=TranscriptResponse, max_body_size=MAX_AUDIO_BYTES)
async def transcribe_voice(
    settings: AppSettings, worker: Worker, file: Annotated[UploadFile, File()]
) -> TranscriptResponse:
    chunks: list[bytes] = []
    size = 0
    try:
        while chunk := await file.read(1024 * 1024):
            size += len(chunk)
            if size > MAX_AUDIO_BYTES:
                raise Problem(413, "AUDIO_TOO_LARGE", "Audio must be smaller than 20 MB.")
            chunks.append(chunk)
        started = time.perf_counter()
        result = await transcribe_audio(b"".join(chunks), FilePath(file.filename or "audio").name, settings)
        if settings.is_development:
            _voice_log.info(
                "transcription_complete provider=%s model=%s duration_s=%s bytes=%d latency_ms=%d",
                result["provider"], result["model"], result["durationSeconds"], size,
                round((time.perf_counter() - started) * 1000),
            )
        return TranscriptResponse.model_validate(result)
    finally:
        await file.close()


@router.post("/evidence", response_model=EvidenceAttachResult, max_body_size=20_000_000)
async def upload_evidence(
    settings: AppSettings,
    db: Db,
    worker: Worker,
    file: Annotated[UploadFile, File()],
    target_type: Annotated[Literal["WORK_EVENT", "PAYMENT_CLAIM", "EXPENSE_CLAIM", "MOVEMENT", "LINE_ITEM"], Form()],
    target_id: Annotated[UUID, Form()],
    claim_version: Annotated[int | None, Form(ge=1)] = None,
    assertion: Annotated[str | None, Form(max_length=240)] = None,
) -> EvidenceAttachResult:
    data = await file.read(20_000_001)
    try:
        return await run_in_threadpool(
            stage1.attach_evidence,
            db,
            settings.files_dir,
            worker,
            data,
            file.filename or "supporting-file",
            target_type,
            target_id,
            claim_version,
            assertion,
        )
    finally:
        await file.close()


@router.post("/imports/csv", response_model=ImportResult, status_code=201, max_body_size=2_500_000)
async def import_csv(
    db: Db,
    worker: Worker,
    file: Annotated[UploadFile, File()],
    client_request_id: Annotated[UUID, Form()],
    source_name: Annotated[str, Form(max_length=120)] = "",
) -> ImportResult:
    data = await file.read(2_000_001)
    try:
        return await run_in_threadpool(
            stage1_imports.import_csv,
            db,
            worker,
            client_request_id,
            source_name,
            FilePath(file.filename or "").name,
            data,
        )
    finally:
        await file.close()


@router.get("/receivables", response_model=list[ReceivableView])
def get_receivables(db: Db, worker: Worker) -> list[ReceivableView]:
    return stage1.list_receivables(db, worker)


@router.get("/history")
def get_history(db: Db, worker: Worker) -> list[dict[str, Any]]:
    return financial_history.list_history(db, worker)


@router.get("/work-events/{work_id}/detail")
def get_work_detail(work_id: UUID, db: Db, worker: Worker) -> dict[str, Any]:
    result = financial_history.work_detail(db, worker, work_id)
    if result is None:
        raise Problem(404, "WORK_NOT_FOUND", "Work record not found.")
    return result


@router.post("/work-events/{work_id}/payments", response_model=WorkCaptureResult, status_code=201)
def add_payment(
    work_id: UUID, body: WorkPaymentCreate, db: Db, worker: Worker
) -> WorkCaptureResult:
    return stage1.add_payment_to_work(db, worker, work_id, body)


@router.post("/work-events/{work_id}/confirmation-links", response_model=ConfirmationLink, status_code=201)
def create_confirmation_link(
    work_id: UUID, body: ConfirmationLinkCreate, db: Db, worker: Worker
) -> ConfirmationLink:
    link, _ = stage1_confirmations.create_link(db, worker, work_id, body.language)
    return link


@router.post("/work-events/{work_id}/payments/{payment_id}/confirmation-links", response_model=ConfirmationLink, status_code=201)
def create_payment_confirmation_link(
    work_id: UUID, payment_id: UUID, body: ConfirmationLinkCreate, db: Db, worker: Worker
) -> ConfirmationLink:
    link, _ = stage1_confirmations.create_link(db, worker, work_id, body.language, payment_id)
    return link


@router.get("/work-events/{work_id}/confirmation-status", response_model=ConfirmationStatus)
def get_confirmation_status(work_id: UUID, db: Db, worker: Worker) -> ConfirmationStatus:
    return stage1_confirmations.worker_status(db, worker, work_id)
