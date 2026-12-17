import re
from datetime import date
from typing import Any, Literal
from uuid import UUID

from fastapi import APIRouter
from pydantic import Field

from app.api.deps import Db, Worker
from app.core.errors import Problem
from app.schemas.base import Model
from app.services import rbi_household, stage2

router = APIRouter(prefix="/stage2", tags=["Stage 2 reconciliation"])


def _snake_keys(value: Any) -> Any:
    if isinstance(value, list):
        return [_snake_keys(item) for item in value]
    if isinstance(value, dict):
        return {re.sub(r"(?<!^)(?=[A-Z])", "_", key).lower(): _snake_keys(item) for key, item in value.items()}
    return value


class HouseholdAssessment(Model):
    household_id: UUID | None = None
    profile_version: int = Field(default=1, ge=1)
    consent_status: Literal["SELF_ONLY", "CONSENTED_SCOPE", "REVOKED"] = "SELF_ONLY"
    period_start: date | None = None
    period_end: date | None = None
    accommodation: str | None = Field(default=None, max_length=40)
    amenities: list[str] = Field(default_factory=list, max_length=30)
    assets: list[str] = Field(default_factory=list, max_length=30)
    lender_category: str = Field(default="UNSPECIFIED", max_length=40)
    secured: bool = False
    annual_income_paise: int | None = Field(default=None, ge=0)
    monthly_existing_repayment_paise: int | None = Field(default=None, ge=0)
    monthly_proposed_repayment_paise: int = Field(default=0, ge=0)
    future_financed_activity_income_paise: int = Field(default=0, ge=0)
    monthly_expense_paise: int | None = Field(default=None, ge=0)
    members: list[dict[str, Any]] = Field(min_length=1, max_length=20)
    debts: list[dict[str, Any]] = Field(default_factory=list, max_length=100)
    expenses: list[dict[str, Any]] = Field(default_factory=list, max_length=100)


class CashOriginAllocation(Model):
    payment_claim_id: UUID
    amount_paise: int = Field(gt=0)


class CashOriginProposal(Model):
    client_request_id: UUID
    deposit_movement_id: UUID
    allocations: list[CashOriginAllocation] = Field(min_length=1, max_length=50)


class InboxActionResponse(Model):
    client_request_id: UUID
    related_version: int = Field(ge=1)
    choice: Literal["KEEP_DECLARATION", "ADD_EVIDENCE", "PROPOSE_CORRECTION", "REQUEST_HELP"]
    note: str | None = Field(default=None, max_length=500)


class RejectPaymentMatch(Model):
    observation_id: UUID
    note: str = Field(min_length=1, max_length=500)


@router.get("/work-events/{work_id}/snapshot")
def get_snapshot(work_id: UUID, db: Db, worker: Worker) -> dict[str, Any]:
    if db.execute("select 1 from work_events where worker_id=%s and id=%s", (worker, work_id)).fetchone() is None:
        raise Problem(404, "WORK_NOT_FOUND", "Work claim not found.")
    result = stage2.latest_snapshot(db, worker, work_id)
    if result is None:
        raise Problem(404, "ASSESSMENT_PENDING", "The claim is waiting for Stage 2 assessment.")
    return result


@router.get("/inbox")
def get_inbox(db: Db, worker: Worker) -> list[dict[str, Any]]:
    return stage2.list_inbox(db, worker)


@router.post("/household-assessments", status_code=201)
def create_household_assessment(body: HouseholdAssessment, db: Db, worker: Worker) -> dict[str, Any]:
    try:
        normalized = _snake_keys(body.model_dump(mode="python", by_alias=True))
        return rbi_household.persist_household(db, worker, normalized)
    except ValueError as error:
        raise Problem(422, "HOUSEHOLD_INPUT_INVALID", str(error)) from error


@router.post("/cash-origin/proposals", status_code=201)
def create_cash_origin_proposal(body: CashOriginProposal, db: Db, worker: Worker) -> dict[str, Any]:
    try:
        return stage2.propose_cash_origin(db, worker, body.model_dump(mode="python", by_alias=False))
    except ValueError as error:
        raise Problem(422, "CASH_ORIGIN_INVALID", str(error)) from error


@router.post("/inbox/{action_id}/responses")
def answer_action(action_id: UUID, body: InboxActionResponse, db: Db, worker: Worker) -> dict[str, Any]:
    try:
        return stage2.answer_inbox_action(db,worker,action_id,body.client_request_id,body.choice,body.note,body.related_version)
    except ValueError as error:
        raise Problem(409, "ACTION_RESPONSE_CONFLICT", str(error)) from error


@router.get("/outbox")
def get_outbox_status(db: Db, worker: Worker) -> list[dict[str, Any]]:
    return stage2.list_outbox_status(db,worker)


@router.post("/payment-matches/{identity_id}/reject")
def reject_payment_match(identity_id: UUID, body: RejectPaymentMatch, db: Db, worker: Worker) -> dict[str, Any]:
    try:
        return stage2.reject_payment_match(db, worker, identity_id, body.observation_id, body.note)
    except ValueError as error:
        raise Problem(404, "PAYMENT_MATCH_NOT_FOUND", str(error)) from error


@router.get("/relationships/{aggregate_id}")
def get_relationships(aggregate_id: UUID, db: Db, worker: Worker) -> list[dict[str, Any]]:
    return stage2.list_relationships(db,worker,aggregate_id)


@router.get("/graph")
def get_graph_work(db: Db, worker: Worker) -> list[dict[str, Any]]:
    return stage2.list_graph_work(db, worker)


@router.get("/financial-profile")
def get_financial_profile(db: Db, worker: Worker) -> dict[str, Any]:
    return stage2.financial_profile_snapshot(db, worker)


@router.get("/graph/worker")
def get_worker_graph(db: Db, worker: Worker) -> dict[str, Any]:
    return stage2.graph_for_worker(db, worker)


@router.get("/graph/household")
def get_household_graph(db: Db, worker: Worker) -> dict[str, Any]:
    result = stage2.graph_for_household(db, worker)
    if result is None:
        raise Problem(404, "HOUSEHOLD_NOT_FOUND", "No household assessment is available.")
    return result


@router.get("/graph/{work_id}")
def get_work_graph(work_id: UUID, db: Db, worker: Worker) -> dict[str, Any]:
    result = stage2.graph_for_work(db, worker, work_id)
    if result is None:
        raise Problem(404, "ASSESSMENT_NOT_FOUND", "No assessed work record was found.")
    return result
