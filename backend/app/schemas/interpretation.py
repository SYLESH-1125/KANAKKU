from datetime import date
from typing import Literal
from uuid import UUID

from pydantic import Field

from app.schemas.base import Model

Intent = Literal[
    "record_work",
    "record_work_and_payment",
    "record_payment",
    "settle_existing_receivable",
    "record_receivable",
    "record_advance",
    "record_expense",
    "record_money_movement",
    "record_refund",
    "attach_evidence",
    "propose_correction",
    "unknown",
]
Origin = Literal["EXPLICIT", "EXTRACTED", "DEFAULTED", "DERIVED"]
FinancialDirection = Literal["IN", "OUT", "UNKNOWN"]
EconomicPurpose = Literal[
    "WORK_INCOME", "BUSINESS_EXPENSE", "PERSONAL_TRANSFER", "OWN_TRANSFER",
    "CASH_DEPOSIT", "CASH_WITHDRAWAL", "LOAN", "REFUND", "COLLECTED_FOR_OTHER",
    "ADVANCE", "UNKNOWN",
]


class PaymentCandidate(Model):
    amount_paise: int = Field(gt=0)
    payment_method: Literal["CASH", "UPI", "BANK", "PLATFORM", "OTHER", "UNKNOWN"] = "UNKNOWN"
    status: Literal["REPORTED_RECEIVED", "PENDING", "FAILED", "UNKNOWN"] = "UNKNOWN"
    direction: FinancialDirection = "UNKNOWN"
    economic_purpose: EconomicPurpose = "UNKNOWN"
    claim_kind: Literal["RECEIPT", "ADVANCE", "PLATFORM_GROSS", "INCENTIVE", "DEDUCTION", "REFUND", "OTHER"] = "RECEIPT"
    field_origin: Origin = "EXTRACTED"


class InterpretationCandidate(Model):
    intent: Intent = "unknown"
    payment_direction: FinancialDirection = "UNKNOWN"
    economic_purpose: EconomicPurpose = "UNKNOWN"
    customer_name: str | None = None
    customer_name_origin: Origin | None = None
    work_description: str | None = None
    service_id: UUID | None = None
    service_id_origin: Origin | None = None
    quantity: float | None = Field(default=None, gt=0)
    quantity_origin: Origin | None = None
    agreed_amount_paise: int | None = Field(default=None, ge=0)
    agreed_amount_origin: Origin | None = None
    payments: list[PaymentCandidate] = Field(default_factory=list)
    work_date: date | None = None
    due_date_phrase: str | None = None
    due_date_origin: Origin | None = None
    completion_status: Literal["PLANNED", "IN_PROGRESS", "COMPLETED", "CANCELLED", "UNKNOWN"] = "UNKNOWN"
    unresolved_fields: list[str] = Field(default_factory=list)
    conflicting_fields: list[str] = Field(default_factory=list)
    clarification_candidates: list[str] = Field(default_factory=list)
    matched_patterns: list[str] = Field(default_factory=list)


class InterpretTextRequest(Model):
    text: str = Field(min_length=1, max_length=4000)
    language: Literal["ta", "hi", "en"] | None = None
    income_stream_id: UUID | None = None


class InterpretTextResponse(Model):
    candidate: InterpretationCandidate
    raw_model_candidate: InterpretationCandidate | None = None
    validation_issues: list[str] = Field(default_factory=list)
    model_used: str | None = None
    safe_for_work_capture: bool = False
    review_reasons: list[str] = Field(default_factory=list)
    provider: Literal["RULES", "OLLAMA", "GROQ"]
    fallback_reason: str | None = None
    requires_worker_review: Literal[True] = True
    saved: Literal[False] = False


class TranscriptResponse(Model):
    transcript: str
    language: Literal["ta", "hi", "en"] | None
    speaking_language: Literal["en", "ta", "mixed", "hi"]
    effective_language: Literal["en", "ta", "hi"]
    language_review_required: bool = False
    duration_seconds: float = Field(ge=0, le=120)
    provider: Literal["faster_whisper"]
    model: str
    requires_worker_review: Literal[True] = True

