import hmac
import json
import logging
from datetime import datetime, timedelta, timezone
from typing import Annotated, Literal

from fastapi import APIRouter, BackgroundTasks, FastAPI, Query, Request, Response
from fastapi.responses import PlainTextResponse

from app.api.deps import AppSettings, Db, Worker
from app.core.errors import Problem
from app.schemas.account import Phone
from app.schemas.base import Model
from app.services import whatsapp
from app.services.whatsapp_client import MetaDeliveryError

router = APIRouter(prefix="/whatsapp", tags=["whatsapp"])
log = logging.getLogger("kanakku.whatsapp")
INDIA = timezone(timedelta(hours=5, minutes=30))
MAX_INBOUND_ATTEMPTS = 5


class LinkRequest(Model):
    language: Literal["en", "ta", "hi"]
    intended_number: Phone | None = None
    replace_existing: bool = False
    allow_shared_demo: bool = False


class LinkCode(Model):
    code: str
    expires_in_seconds: int
    number: str
    intended_number_masked: str
    """The KANAKKU WhatsApp number, digits only, to open a chat with."""


class LinkState(Model):
    available: bool
    linked: bool
    number: str
    demo_synthetic: bool = False
    demo_link_allowed: bool = False
    linked_number_masked: str | None = None
    pending_number_masked: str | None = None
    expires_at: datetime | None = None


@router.get("/link")
def link_state(connection: Db, worker: Worker, settings: AppSettings) -> LinkState:
    linked, pending, expires_at = whatsapp.link_status(connection, worker)
    demo_synthetic = connection.execute(
        "select demo_synthetic from workers where id=%s", (worker,)
    ).fetchone()[0]
    return LinkState(
        available=settings.whatsapp_ready,
        linked=linked is not None,
        number=settings.whatsapp_number,
        demo_synthetic=bool(demo_synthetic),
        demo_link_allowed=bool(demo_synthetic and settings.is_development),
        linked_number_masked=whatsapp.mask_number(linked) if linked else None,
        pending_number_masked=whatsapp.mask_number(pending) if pending else None,
        expires_at=expires_at,
    )


@router.post("/link")
def new_link_code(
    request: LinkRequest, connection: Db, worker: Worker, settings: AppSettings
) -> LinkCode:
    if not settings.whatsapp_ready:
        raise Problem(503, "WHATSAPP_OFF", "WhatsApp is not set up on this server.")
    code, intended = whatsapp.new_link_code(
        connection, settings.secret_key, worker, request.language,
        request.intended_number, request.replace_existing,
        settings.is_development, request.allow_shared_demo,
    )
    return LinkCode(
        code=code,
        expires_in_seconds=int(whatsapp.CODE_LIFE.total_seconds()),
        number=settings.whatsapp_number,
        intended_number_masked=whatsapp.mask_number(intended),
    )


@router.delete("/link/pending", status_code=204)
def cancel_link_code(connection: Db, worker: Worker) -> None:
    whatsapp.cancel_link_code(connection, worker)


@router.delete("/link", status_code=204)
def unlink(connection: Db, worker: Worker) -> None:
    whatsapp.unlink(connection, worker)


@router.get("/webhook", response_class=PlainTextResponse)
def verify_webhook(
    settings: AppSettings,
    mode: Annotated[str, Query(alias="hub.mode")] = "",
    token: Annotated[str, Query(alias="hub.verify_token")] = "",
    challenge: Annotated[str, Query(alias="hub.challenge", max_length=200)] = "",
) -> str:
    """Meta calls this once, when the webhook address is saved in the Meta dashboard."""
    if (
        not settings.whatsapp_ready
        or mode != "subscribe"
        or not hmac.compare_digest(token, settings.whatsapp_verify_token)
    ):
        raise Problem(403, "FORBIDDEN", "Wrong verify token.")
    return challenge


@router.post("/webhook")
async def receive(request: Request, background: BackgroundTasks, settings: AppSettings) -> Response:
    """Validate and durably queue signed messages before acknowledging Meta."""
    if not settings.whatsapp_ready:
        raise Problem(404, "NOT_FOUND", "WhatsApp is not set up on this server.")
    body = await request.body()
    whatsapp.check_signature(
        settings.whatsapp_app_secret, body, request.headers.get("x-hub-signature-256")
    )
    try:
        payload = json.loads(body)
    except ValueError:
        raise Problem(400, "INVALID", "Not JSON.") from None
    messages = [
        message
        for entry in payload.get("entry") or []
        for change in entry.get("changes") or []
        if change.get("field") == "messages"
        for message in (change.get("value") or {}).get("messages") or []
        if isinstance(message, dict) and message.get("id")
    ]
    with request.app.state.pool.connection() as connection:
        connection.autocommit = True
        try:
            new = [str(one["id"])[:200] for one in messages if whatsapp.enqueue_inbound(connection, one)]
        finally:
            connection.autocommit = False
    for message_id in new:
        background.add_task(process_inbound, request.app, message_id)
    return Response(status_code=200)


def process_inbound(app: FastAPI, message_id: str) -> bool:
    """Complete one message and its marker atomically; failed rows can be retried."""
    settings = app.state.settings
    try:
        with app.state.pool.connection() as connection, connection.transaction():
            row = connection.execute(
                """select payload from whatsapp_messages where id=%s
                       and processing_status in ('PENDING','FAILED')
                       and next_attempt_at <= now() and attempts < %s
                       for update skip locked""", (message_id, MAX_INBOUND_ATTEMPTS),
            ).fetchone()
            if row is None:
                return False
            whatsapp.handle(
                connection,
                app.state.whatsapp,
                settings.secret_key,
                settings.files_dir,
                row[0],
                datetime.now(INDIA).date(),
                settings,
            )
            connection.execute("""update whatsapp_messages set processing_status='DONE',
                    payload=null, attempts=attempts+1, locked_at=null, last_error_code=null
                    where id=%s""", (message_id,))
        return True
    except Exception as error:  # noqa: BLE001 - preserve the durable row for a bounded retry
        log.warning("WhatsApp inbound processing failed: %s", type(error).__name__)
        error_code = error.code if isinstance(error, MetaDeliveryError) else "PROCESSING_FAILED"
        with app.state.pool.connection() as connection:
            connection.execute("""update whatsapp_messages set processing_status='FAILED',
                attempts=attempts+1, next_attempt_at=now()+interval '15 seconds',
                last_error_code=%s where id=%s and processing_status<>'DONE'""",
                (error_code, message_id))
        return False


def recover_inbound(app: FastAPI, stop) -> None:
    """Drain previously acknowledged rows after a process restart."""
    while not stop.is_set():
        if app.state.settings.whatsapp_ready:
            try:
                with app.state.pool.connection() as connection:
                    ids = [row[0] for row in connection.execute(
                        """select id from whatsapp_messages where processing_status in ('PENDING','FAILED')
                           and next_attempt_at <= now() and attempts < %s
                           order by received_at limit 10""", (MAX_INBOUND_ATTEMPTS,)
                    ).fetchall()]
                for message_id in ids:
                    process_inbound(app, message_id)
            except Exception:
                log.exception("WhatsApp inbound recovery failed")
        stop.wait(5)
