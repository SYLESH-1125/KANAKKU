"""Worker-scoped review of durable WhatsApp financial drafts."""

from datetime import date, datetime
from typing import Literal
from uuid import UUID

from fastapi import APIRouter
from pydantic import Field

from app.api.deps import AppSettings, Db, Worker
from app.schemas.base import Model
from app.services import whatsapp_drafts

router = APIRouter(prefix="/whatsapp/drafts", tags=["whatsapp-drafts"])


class DraftView(Model):
    id: UUID
    status: Literal["OPEN", "SAVED", "DROPPED"]
    source: Literal["WHATSAPP"]
    received_at: datetime
    amount_paise: int | None
    customer_name: str | None
    description: str | None
    payment_method: str | None
    direction: str | None
    category: str | None
    occurred_on: date | None
    suggested_occupation_code: str | None
    missing_fields: list[str]
    has_receipt: bool
    work_event_id: UUID | None = None


class DraftUpdate(Model):
    amount_paise: int | None = Field(default=None, gt=0)
    customer_name: str | None = Field(default=None, max_length=60)
    description: str | None = Field(default=None, min_length=1, max_length=120)
    payment_method: Literal["CASH", "UPI", "BANK", "OTHER"] | None = None
    direction: Literal["IN", "OUT"] | None = None
    category: Literal["WORK_INCOME", "OTHER_INCOME", "LOAN_RECEIVED", "PERSONAL_TRANSFER",
                      "REIMBURSEMENT", "BUSINESS_EXPENSE", "HOUSEHOLD_EXPENSE", "LOAN_REPAYMENT"] | None = None
    occurred_on: date | None = None


class DraftConfirm(Model):
    income_stream_id: UUID | None = None
    work_value_paise: int | None = Field(default=None, gt=0)
    settlement_work_id: UUID | None = None


@router.get("", response_model=list[DraftView])
def list_drafts(db: Db, worker: Worker, include_saved: bool = False) -> list[dict]:
    return whatsapp_drafts.list_open(db, worker, include_saved)


@router.get("/{draft_id}", response_model=DraftView)
def get_draft(draft_id: UUID, db: Db, worker: Worker) -> dict:
    return whatsapp_drafts.get_open(db, worker, draft_id)


@router.put("/{draft_id}", response_model=DraftView)
def update_draft(draft_id: UUID, body: DraftUpdate, db: Db, worker: Worker) -> dict:
    return whatsapp_drafts.update_open(db, worker, draft_id,
                                      body.model_dump(exclude_unset=True))


@router.post("/{draft_id}/confirm")
def confirm_draft(draft_id: UUID, body: DraftConfirm, db: Db, worker: Worker,
                  settings: AppSettings) -> dict:
    return whatsapp_drafts.confirm(
        db, settings.files_dir, worker, draft_id,
        income_stream_id=body.income_stream_id,
        work_value_paise=body.work_value_paise,
        settlement_work_id=body.settlement_work_id,
    )


@router.delete("/{draft_id}", status_code=204)
def discard_draft(draft_id: UUID, db: Db, worker: Worker) -> None:
    whatsapp_drafts.discard(db, worker, draft_id)
