from fastapi import APIRouter, Request, Response

from app.api.deps import AppSettings, Db, Token, Worker
from app.core.config import Settings
from app.core.errors import Problem
from app.schemas.account import (
    Account,
    AccountProfile,
    CodeCheck,
    CodeRequest,
    CodeSent,
    LoggedIn,
    Profile,
)
from app.services import auth, files
from app.services.supabase_phone import LoginServiceDown

router = APIRouter(tags=["account"])


@router.post("/auth/code")
def send_code(body: CodeRequest, request: Request, db: Db, settings: AppSettings) -> CodeSent:
    can_send = settings.supabase_phone_ready or settings.whatsapp_login_ready
    if not settings.is_development and not can_send:
        # No way to send the code is set up. Failing is safer than showing it.
        raise Problem(503, "NO_SMS", "Login codes cannot be sent yet.")
    client = request.client.host if request.client else ""
    challenge, code = auth.create_code(db, settings.secret_key, body.phone, client)
    test_code = None
    if settings.is_development:
        test_code = code
    elif settings.supabase_phone_ready:
        sent = request.app.state.supabase.send(body.phone)
    else:
        sent = request.app.state.whatsapp.send(login_code_message(body.phone, code, settings))
    if test_code is None and not sent:
        raise Problem(503, "CODE_NOT_SENT", "The code could not be sent. Try again soon.")
    return CodeSent(
        challenge_id=challenge,
        expires_in_seconds=int(auth.CODE_LIFE.total_seconds()),
        test_code=test_code,
    )


def login_code_message(phone: str, code: str, settings: Settings) -> dict:
    """Meta's authentication template: the code in the text and in its copy-code button."""
    value = [{"type": "text", "text": code}]
    return {
        "to": phone.removeprefix("+"),
        "type": "template",
        "template": {
            "name": settings.whatsapp_login_template,
            "language": {"code": settings.whatsapp_login_language},
            "components": [
                {"type": "body", "parameters": value},
                {"type": "button", "sub_type": "url", "index": "0", "parameters": value},
            ],
        },
    }


@router.post("/auth/verify")
def check_code(
    body: CodeCheck, request: Request, response: Response, db: Db, settings: AppSettings
) -> LoggedIn:
    # Supabase holds the code it sent, so it is asked; otherwise the code is checked here.
    outside = None
    if not settings.is_development and settings.supabase_phone_ready:
        outside = request.app.state.supabase.check
    try:
        worker, phone, token, is_new = auth.check_code(
            db, settings.secret_key, body.challenge_id, body.code, outside
        )
    except LoginServiceDown as error:
        raise Problem(
            503, "CODE_NOT_CHECKED", "The code could not be checked. Try again."
        ) from error
    response.headers["Cache-Control"] = "no-store"
    return LoggedIn(token=token, worker_id=worker, phone=phone, is_new=is_new)


@router.post("/auth/logout", status_code=204)
def log_out(db: Db, token: Token) -> None:
    auth.end_session(db, token)


@router.get("/account")
def read_account(db: Db, worker: Worker) -> Account:
    phone, created_at, count, demo_synthetic = db.execute(
        """select phone, created_at,
             (select count(*) from transactions where worker_id = workers.id), demo_synthetic
           from workers where id = %s""",
        (worker,),
    ).fetchone()
    return Account(phone=phone, created_at=created_at, record_count=count, demo_synthetic=demo_synthetic)


@router.get("/account/profile", response_model=AccountProfile)
def read_account_profile(db: Db, worker: Worker, response: Response) -> AccountProfile:
    """The authenticated server identity. Login reads this before any phone profile is synced."""
    profile, updated_at, demo_synthetic = db.execute(
        "select profile,profile_updated_at,demo_synthetic from workers where id=%s", (worker,)
    ).fetchone()
    response.headers["Cache-Control"] = "private, no-store"
    return AccountProfile(worker_id=worker, demo_synthetic=demo_synthetic,
                          profile=Profile.model_validate(profile or {}), profile_updated_at=updated_at)


@router.delete("/account", status_code=204)
def erase_account(db: Db, worker: Worker, settings: AppSettings) -> None:
    """Erases the worker and everything kept for them, at once."""
    with db.transaction():
        db.execute("set local kanakku.erasing = 'on'")
        db.execute(
            "delete from login_codes where phone = (select phone from workers where id = %s)",
            (worker,),
        )
        db.execute("delete from workers where id = %s", (worker,))
    files.erase_all(settings.files_dir, worker)
