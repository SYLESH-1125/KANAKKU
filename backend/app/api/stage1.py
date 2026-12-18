import logging
import time
from pathlib import Path as FilePath
from typing import Annotated, Any, Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, File, Form, Header, Path, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import Response
from starlette.background import BackgroundTask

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

_voice_log = logging.getLogger("uvicorn.error")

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
    body: InterpretTextRequest, db: Db, worker: Worker, settings: AppSettings,
    request_id: Annotated[UUID | None, Header(alias="X-Voice-Request-ID")] = None,
) -> Response:
    if body.income_stream_id is not None and db.execute(
        "select 1 from income_streams where worker_id = %s and id = %s and archived_at is null",
        (worker, body.income_stream_id),
    ).fetchone() is None:
        raise Problem(404, "STREAM_NOT_FOUND", "Income stream not found.")
    started = time.perf_counter()
    correlation = str(request_id or uuid4())
    candidate, provider, fallback, raw_model_candidate, validation_issues, model_used = await interpret_text(body.text, settings, request_id=correlation)
    if settings.is_development:
        _voice_log.info(
            "[VOICE][%s] interpretation_complete provider=%s model=%s fallback=%s issues=%d latency_ms=%d",
            correlation, provider, model_used or "none", fallback or "none", len(validation_issues),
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
    safe_intents = {"record_work", "record_work_and_payment"}
    complete_work = (
        candidate.agreed_amount_paise is not None
        and bool(candidate.customer_name)
        and bool(candidate.work_description)
        and not (set(candidate.unresolved_fields) & {"intent", "agreed_amount", "customer", "service", "payment"})
        and all(payment.status in {"REPORTED_RECEIVED", "PENDING"} for payment in candidate.payments)
    )
    safe = candidate.intent in safe_intents and complete_work and not validation_issues and not candidate.conflicting_fields
    review_reasons: list[str] = []
    if not safe:
        labels = {
            "en": {"customer": "Add the customer name.", "service": "Choose the work or service.",
                   "agreed_amount": "Enter the agreed work amount.", "payment": "Check the payment details.",
                   "intent": "Choose what kind of activity this is."},
            "ta": {"customer": "வாடிக்கையாளர் பெயரைச் சேர்க்கவும்.", "service": "வேலை அல்லது சேவையைத் தேர்ந்தெடுக்கவும்.",
                   "agreed_amount": "ஒப்புக்கொண்ட வேலைத் தொகையை உள்ளிடவும்.", "payment": "பண விவரங்களைச் சரிபார்க்கவும்.",
                   "intent": "இந்தப் பதிவின் வகையைத் தேர்ந்தெடுக்கவும்."},
            "hi": {"customer": "ग्राहक का नाम जोड़ें।", "service": "काम या सेवा चुनें।",
                   "agreed_amount": "तय की गई काम की राशि दर्ज करें।", "payment": "भुगतान विवरण जाँचें।",
                   "intent": "इस गतिविधि का प्रकार चुनें।"},
        }[body.language or "en"]
        review_reasons = [labels[field] for field in dict.fromkeys(candidate.unresolved_fields) if field in labels]
        if candidate.agreed_amount_paise is None and labels["agreed_amount"] not in review_reasons:
            review_reasons.append(labels["agreed_amount"])
        if not candidate.customer_name and labels["customer"] not in review_reasons:
            review_reasons.append(labels["customer"])
        if not candidate.work_description and labels["service"] not in review_reasons:
            review_reasons.append(labels["service"])
        if candidate.intent not in safe_intents:
            review_reasons.append(labels["intent"])
        if candidate.conflicting_fields or validation_issues:
            review_reasons.append({"en": "Check details that do not agree with the recording.",
                                   "ta": "பதிவுடன் பொருந்தாத விவரங்களைச் சரிபார்க்கவும்.",
                                   "hi": "रिकॉर्डिंग से अलग विवरण जाँचें।"}[body.language or "en"])
        if not review_reasons:
            review_reasons.append({"en": "Complete the missing work and payment details before saving.",
                                   "ta": "சேமிப்பதற்கு முன் விடுபட்ட வேலை மற்றும் பண விவரங்களை நிரப்பவும்.",
                                   "hi": "सहेजने से पहले छूटे हुए काम और भुगतान विवरण भरें।"}[body.language or "en"])
    if settings.is_development:
        _voice_log.info("[VALIDATION][%s] draft_ready safe=%s issues=%d total_ms=%d", correlation,
                        safe,
                        len(validation_issues), round((time.perf_counter() - started) * 1000))
    response = InterpretTextResponse(
        candidate=candidate,
        raw_model_candidate=raw_model_candidate,
        validation_issues=validation_issues,
        model_used=model_used,
        safe_for_work_capture=safe,
        review_reasons=review_reasons,
        provider=provider,
        fallback_reason=fallback,
    )
    # Serialize before returning so a malformed provider result cannot leave the
    # client waiting after the draft-ready diagnostic.
    serialized = response.model_dump_json(by_alias=True)
    if settings.is_development:
        _voice_log.info("[VOICE][%s] response_serialized bytes=%d total_ms=%d", correlation,
                        len(serialized), round((time.perf_counter() - started) * 1000))
    sent = BackgroundTask(_voice_log.info, "[VOICE][%s] response_sent status=200", correlation) if settings.is_development else None
    return Response(content=serialized, media_type="application/json", background=sent)


@router.post("/voice/transcribe", response_model=TranscriptResponse, max_body_size=MAX_AUDIO_BYTES)
async def transcribe_voice(
    settings: AppSettings, worker: Worker, file: Annotated[UploadFile, File()],
    request_id: Annotated[UUID | None, Header(alias="X-Voice-Request-ID")] = None,
    speaking_language: Annotated[Literal["en", "ta", "mixed", "hi"], Header(alias="X-Speaking-Language")] = "en",
    app_language: Annotated[Literal["en", "ta", "hi"], Header(alias="X-App-Language")] = "en",
) -> TranscriptResponse:
    correlation = str(request_id or uuid4())
    started = time.perf_counter()
    chunks: list[bytes] = []
    size = 0
    try:
        while chunk := await file.read(1024 * 1024):
            size += len(chunk)
            if size > MAX_AUDIO_BYTES:
                raise Problem(413, "AUDIO_TOO_LARGE", "Audio must be smaller than 20 MB.")
            chunks.append(chunk)
        if settings.is_development:
            _voice_log.info("[VOICE][%s] upload_received bytes=%d duration_ms=%d", correlation, size,
                            round((time.perf_counter() - started) * 1000))
        result = await transcribe_audio(b"".join(chunks), FilePath(file.filename or "audio").name, settings,
                                        correlation, speaking_language, app_language)
        if settings.is_development:
            _voice_log.info(
                "[VOICE][%s] transcription_complete provider=%s model=%s duration_s=%s bytes=%d latency_ms=%d",
                correlation, result["provider"], result["model"], result["durationSeconds"], size,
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
    link, _ = stage1_confirmations.create_link(db, worker, work_id, body.language,
                                                replace_pending=body.replace_pending)
    return link


@router.post("/work-events/{work_id}/payments/{payment_id}/confirmation-links", response_model=ConfirmationLink, status_code=201)
def create_payment_confirmation_link(
    work_id: UUID, payment_id: UUID, body: ConfirmationLinkCreate, db: Db, worker: Worker
) -> ConfirmationLink:
    link, _ = stage1_confirmations.create_link(db, worker, work_id, body.language,
                                                payment_id, body.replace_pending)
    return link


@router.get("/work-events/{work_id}/confirmation-status", response_model=ConfirmationStatus)
def get_confirmation_status(work_id: UUID, db: Db, worker: Worker) -> ConfirmationStatus:
    return stage1_confirmations.worker_status(db, worker, work_id)


@router.get("/work-events/{work_id}/payments/{payment_id}/confirmation-status",
            response_model=ConfirmationStatus)
def get_payment_confirmation_status(work_id: UUID, payment_id: UUID,
                                    db: Db, worker: Worker) -> ConfirmationStatus:
    return stage1_confirmations.worker_status(db, worker, work_id, payment_id)
