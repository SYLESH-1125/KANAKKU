from typing import Literal
from uuid import UUID

from app.schemas.base import Model, Moment


class ConfirmationLinkCreate(Model):
    language: Literal["en", "ta", "hi"] = "en"
    replace_pending: bool = False


class ConfirmationLink(Model):
    request_id: UUID
    path: str
    expires_at: Moment


class PublicConfirmation(Model):
    worker_name: str
    work_description: str
    agreed_amount_paise: int | None
    reported_received_paise: int
    outstanding_paise: int | None
    language: Literal["en", "ta", "hi"]


class ConfirmationResponseCreate(Model):
    response: Literal["CONFIRMED", "DISPUTED", "NOT_PAID", "NOT_COMPLETED"]
    note: str | None = None


class ConfirmationStatus(Model):
    status: Literal["NOT_REQUESTED", "AWAITING_RESPONSE", "RESPONDED", "EXPIRED"]
    response: Literal["CONFIRMED", "DISPUTED", "NOT_PAID", "NOT_COMPLETED"] | None = None
    responded_at: Moment | None = None
    expires_at: Moment | None = None
