import hmac
import json
import logging
from datetime import datetime, timedelta, timezone
from typing import Annotated, Literal

from fastapi import APIRouter, BackgroundTasks, FastAPI, Query, Request, Response
from fastapi.responses import PlainTextResponse

from app.api.deps import AppSettings, Db, Worker
from app.core.errors import Problem
from app.schemas.base import Model
from app.services import whatsapp

router = APIRouter(prefix="/whatsapp", tags=["whatsapp"])
log = logging.getLogger("kanakku.whatsapp")
INDIA = timezone(timedelta(hours=5, minutes=30))


class LinkRequest(Model):
    language: Literal["en", "ta", "hi"]


class LinkCode(Model):
    code: str
    expires_in_seconds: int
    number: str
    """The KANAKKU WhatsApp number, digits only, to open a chat with."""


class LinkState(Model):
    available: bool
    linked: bool
    number: str


@router.get("/link")
def link_state(connection: Db, worker: Worker, settings: AppSettings) -> LinkState:
    return LinkState(
        available=settings.whatsapp_ready,
        linked=whatsapp.is_linked(connection, worker),
        number=settings.whatsapp_number,
    )


@router.post("/link")
def new_link_code(
    request: LinkRequest, connection: Db, worker: Worker, settings: AppSettings
) -> LinkCode:
    if not settings.whatsapp_ready:
        raise Problem(503, "WHATSAPP_OFF", "WhatsApp is not set up on this server.")
    code = whatsapp.new_link_code(connection, settings.secret_key, worker, request.language)
    return LinkCode(
        code=code,
        expires_in_seconds=int(whatsapp.CODE_LIFE.total_seconds()),
        number=settings.whatsapp_number,
    )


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
    """Meta delivers messages here. The reply is sent at once, and each message is handled after
    it, so that Meta does not wait and deliver it again."""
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
        new = [one for one in messages if whatsapp.first_time(connection, str(one["id"]))]
        connection.autocommit = False
    for message in new:
        background.add_task(_handle, request.app, message)
    return Response(status_code=200)


def _handle(app: FastAPI, message: dict) -> None:
    settings = app.state.settings
    try:
        with app.state.pool.connection() as connection:
            connection.autocommit = True
            try:
                whatsapp.handle(
                    connection,
                    app.state.whatsapp,
                    settings.secret_key,
                    settings.files_dir,
                    message,
                    datetime.now(INDIA).date(),
                )
            finally:
                connection.autocommit = False
    except Exception as error:  # noqa: BLE001 - one bad message must not stop the others.
        log.error("WhatsApp message not handled: %s", type(error).__name__)
