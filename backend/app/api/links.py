import secrets
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Cookie, Form, Request
from fastapi.responses import HTMLResponse
from pydantic import ValidationError

from app.api.deps import AppSettings, Db, Worker
from app.schemas.base import Model, Moment
from app.schemas.records import Language
from app.services import links, stage1_confirmations
from app.sharing.customer_page import message_page, question_page

router = APIRouter(tags=["customer links"])
pages = APIRouter(prefix="/c", include_in_schema=False)

HEADERS = {
    "Cache-Control": "no-store",
    "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; "
    "form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
    # The address holds the secret, so it must not travel to any other site.
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
}


class LinkRequest(Model):
    language: Language


class Link(Model):
    path: str
    expires_at: Moment


@router.post("/records/{transaction}/link")
def create_link(transaction: UUID, body: LinkRequest, db: Db, worker: Worker) -> Link:
    token, expires = links.create(db, worker, transaction, body.language)
    return Link(path=f"/c/{token}", expires_at=expires)


DEVICE_COOKIE = "kanakku_device"
DEVICE_LIFE = 2 * 365 * 24 * 60 * 60


def html(text: str, status: int = 200) -> HTMLResponse:
    return HTMLResponse(text, status_code=status, headers=HEADERS)


def marked(response: HTMLResponse, request: Request, device: str | None) -> HTMLResponse:
    """Gives this browser a random mark once, so one device answering for many can be seen."""
    if not device:
        response.set_cookie(
            DEVICE_COOKIE,
            secrets.token_urlsafe(18),
            max_age=DEVICE_LIFE,
            path="/c",
            httponly=True,
            samesite="lax",
            secure=request.url.scheme == "https",
        )
    return response


def ended(db: Db, token: str) -> HTMLResponse:
    return html(message_page(links.language_of(db, token), "gone", "why"), 410)


def ask(asked: links.Asked, *, problem: str | None = None) -> HTMLResponse:
    page = question_page(
        asked.language,
        worker=asked.worker_name,
        customer=asked.customer_name,
        work=asked.description,
        day=asked.occurred_on,
        amount_paise=asked.amount_paise,
        problem=problem,
    )
    return html(page, 422 if problem else 200)


# Opening the page changes nothing, because messaging apps open links to show a preview.
Device = Annotated[str | None, Cookie(alias=DEVICE_COOKIE, max_length=64)]


@pages.get("/{token}")
def show_page(token: str, db: Db, request: Request, device: Device = None) -> HTMLResponse:
    asked = links.find(db, token)
    return marked(ask(asked), request, device) if asked else ended(db, token)


Answer = Annotated[str, Form(max_length=20)]


@pages.post("/{token}", max_body_size=10_000)
def save_answers(
    token: str,
    db: Db,
    request: Request,
    settings: AppSettings,
    device: Device = None,
    work_done: Answer = "",
    amount_right: Answer = "",
    paid: Answer = "",
    amount: Answer = "",
    phone: Answer = "",
) -> HTMLResponse:
    asked = links.find(db, token)
    if asked is None:
        return ended(db, token)
    paise = 0 if paid == "no" else links.read_amount(amount)
    number = links.read_phone(phone)
    if {work_done, amount_right, paid} - {"yes", "no"} or paise is None or number is None:
        return marked(ask(asked, problem="missing"), request, device)
    # The worker cannot confirm their own work.
    if number == asked.worker_phone:
        return marked(ask(asked, problem="own"), request, device)
    key = settings.secret_key
    saved = links.answer(
        db,
        token,
        done=work_done == "yes",
        right=amount_right == "yes",
        paid=paid == "yes",
        paid_paise=paise,
        confirmer=links.code_for(key, asked.worker_id, "phone", number),
        device=links.code_for(key, asked.worker_id, "device", device) if device else None,
    )
    if not saved:
        return ended(db, token)
    return html(message_page(asked.language, "thanks", "saved"))


@pages.get("/claim/{token}")
def show_stage1_claim(token: str, db: Db) -> HTMLResponse:
    claim = stage1_confirmations.public_claim(db, token)
    return HTMLResponse(
        stage1_confirmations.page(claim, token),
        status_code=200 if claim else 410,
        headers=HEADERS,
    )


@pages.post("/claim/{token}", max_body_size=10_000)
def answer_stage1_claim(
    token: str,
    db: Db,
    response: Annotated[str, Form(max_length=20)],
    note: Annotated[str, Form(max_length=500)] = "",
) -> HTMLResponse:
    from app.schemas.confirmation import ConfirmationResponseCreate

    try:
        body = ConfirmationResponseCreate(response=response, note=note.strip() or None)
    except ValidationError:
        claim = stage1_confirmations.public_claim(db, token)
        page_html = stage1_confirmations.page(claim, token)
        return HTMLResponse(page_html, status_code=422, headers=HEADERS)
    saved = stage1_confirmations.answer(db, token, body)
    if not saved:
        return HTMLResponse(
            stage1_confirmations.page(None, token), status_code=410, headers=HEADERS
        )
    return HTMLResponse(
        "<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width'>"
        "<title>Response recorded</title><h1>Response recorded</h1>"
        "<p>Your response was saved separately from the worker's claim.</p>",
        headers=HEADERS,
    )
