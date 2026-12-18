"""Authenticated routes for the local DigiLocker-style e-Shram simulation."""
from uuid import UUID

from fastapi import APIRouter
from pydantic import Field

from app.api.deps import AppSettings, Db, Worker
from app.schemas.base import Model
from app.services import digilocker_mock as flow

router = APIRouter(prefix="/verification/digilocker", tags=["simulated verification"])


class SessionBody(Model):
    session_id: UUID


class SendOtp(SessionBody):
    identity_key: str = Field(min_length=1, max_length=30)


class VerifyOtp(SessionBody):
    otp: str = Field(pattern=r"^[0-9]{6}$")


class Consent(SessionBody):
    state: str = Field(min_length=20, max_length=100)
    allow: bool


@router.post("/initiate", status_code=201)
def initiate(db: Db, worker: Worker, settings: AppSettings) -> dict:
    return flow.initiate(db, worker, settings)


@router.post("/mock/send-otp")
def send_otp(body: SendOtp, db: Db, worker: Worker, settings: AppSettings) -> dict:
    return flow.send_otp(db, worker, settings, body.session_id, body.identity_key)


@router.post("/mock/verify-otp")
def verify_otp(body: VerifyOtp, db: Db, worker: Worker, settings: AppSettings) -> dict:
    return flow.verify_otp(db, worker, settings, body.session_id, body.otp)


@router.post("/mock/consent")
def consent(body: Consent, db: Db, worker: Worker, settings: AppSettings) -> dict:
    return flow.consent(db, worker, settings, body.session_id, body.state, body.allow)


@router.get("/callback")
def callback(session_id: UUID, state: str, code: str, db: Db, worker: Worker, settings: AppSettings) -> dict:
    return flow.callback(db, worker, settings, session_id, state, code)


@router.get("/status")
def status(db: Db, worker: Worker, settings: AppSettings) -> dict:
    flow.require_mock(settings)
    return flow.status_for_worker(db, worker)


@router.post("/retry", status_code=201)
def retry(db: Db, worker: Worker, settings: AppSettings) -> dict:
    return flow.initiate(db, worker, settings)


@router.post("/cancel")
def cancel(body: SessionBody, db: Db, worker: Worker, settings: AppSettings) -> dict:
    return flow.cancel(db, worker, settings, body.session_id)
