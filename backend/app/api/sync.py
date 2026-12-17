from typing import Annotated

from fastapi import APIRouter, Path, Request, Response
from fastapi.concurrency import run_in_threadpool

from app.api.deps import AppSettings, Db, Worker
from app.ingestion.documents.receipt_file import MAX_BYTES
from app.schemas.records import SyncReply, SyncRequest
from app.services import files
from app.services import sync as service

router = APIRouter(tags=["sync"])

Fingerprint = Annotated[str, Path(pattern=r"^[0-9a-f]{64}$")]


@router.post("/sync", max_body_size=3_000_000)
def sync(body: SyncRequest, db: Db, worker: Worker) -> SyncReply:
    return service.sync(db, worker, body)


@router.put("/files/{fingerprint}", status_code=204, max_body_size=MAX_BYTES)
async def save_file(
    fingerprint: Fingerprint, request: Request, db: Db, worker: Worker, settings: AppSettings
) -> None:
    data = await request.body()
    await run_in_threadpool(files.save, db, settings.files_dir, worker, fingerprint, data)


@router.get("/files/{fingerprint}")
def read_file(fingerprint: Fingerprint, worker: Worker, settings: AppSettings) -> Response:
    data = files.read(settings.files_dir, worker, fingerprint)
    return Response(
        data,
        media_type=files.content_type(data),
        headers={"Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"},
    )
