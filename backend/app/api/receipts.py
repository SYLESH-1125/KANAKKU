from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Request, Response
from fastapi.concurrency import run_in_threadpool

from app.core.errors import Problem
from app.ingestion.documents.receipt_file import (
    MAX_BYTES,
    ReaderBusy,
    TooManyPages,
    UnreadableFile,
    read_lines,
)
from app.ingestion.documents.receipt_parser import parse_receipt
from app.schemas.receipt import ReceiptReading

router = APIRouter(prefix="/receipts", tags=["receipts"])

INDIA = timezone(timedelta(hours=5, minutes=30))


@router.post("/read", max_body_size=MAX_BYTES)
async def read_receipt(request: Request, response: Response) -> ReceiptReading:
    """Reads a payment screenshot or PDF sent as the request body, and forgets it."""
    data = await request.body()
    try:
        lines = await run_in_threadpool(read_lines, data)
    except UnreadableFile:
        raise Problem(422, "UNREADABLE_FILE", "This is not a picture or PDF we can open.") from None
    except TooManyPages:
        raise Problem(
            422, "TOO_MANY_PAGES", "Upload one payment receipt, not a statement."
        ) from None
    except ReaderBusy:
        raise Problem(503, "BUSY", "Another receipt is being read. Try again.") from None
    response.headers["Cache-Control"] = "no-store"
    return parse_receipt(lines, today=datetime.now(INDIA).date())
