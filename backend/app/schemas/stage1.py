from datetime import date
from decimal import Decimal
from typing import Annotated, Literal
from uuid import UUID, uuid4

from pydantic import Field, StringConstraints, model_validator

from app.schemas.base import Model, Moment

Paise = Annotated[int, Field(gt=0, le=1_00_00_000 * 100)]
ShortLabel = Annotated[str, StringConstraints(min_length=1, max_length=120)]
SourceType = Literal["MANUAL", "VOICE", "OCR", "MESSAGE", "CSV", "ORGANIZATION", "WHATSAPP", "UNKNOWN"]
FieldOrigin = Literal["EXPLICIT", "EXTRACTED", "DEFAULTED", "DERIVED"]


class TemplateService(Model):
    code: ShortLabel
    label: ShortLabel
    aliases: list[Annotated[str, StringConstraints(max_length=80)]] = Field(default_factory=list)


class Template(Model):
    code: ShortLabel
    version: Annotated[int, Field(ge=1)]
    label: ShortLabel
    services: list[TemplateService]


class IncomeStreamCreate(Model):
    occupation_code: Literal["TAILOR", "DELIVERY", "DAIRY", "TUTOR", "FREELANCER", "CONSTRUCTION", "SHG", "OTHER_WORK"]
    label: ShortLabel


class ServiceCreate(Model):
    label: ShortLabel
    aliases: list[Annotated[str, StringConstraints(max_length=80)]] = Field(default_factory=list, max_length=20)
    default_rate_paise: Annotated[int, Field(gt=0, le=1_00_00_000 * 100)] | None = None


class IncomeStreamView(Model):
    id: UUID
    occupation_code: str
    occupation_version: int
    label: str
    created_at: Moment


class ServiceView(Model):
    id: UUID
    income_stream_id: UUID
    label: str
    aliases: list[str]
    default_rate_paise: int | None


class CounterpartyInput(Model):
    id: UUID | None = None
    display_name: Annotated[str, StringConstraints(max_length=120)] | None = None
    phone: Annotated[str, StringConstraints(max_length=20)] | None = None


class WorkLineInput(Model):
    id: UUID = Field(default_factory=uuid4)
    service_id: UUID | None = None
    service_label: ShortLabel
    quantity: Annotated[Decimal, Field(gt=0, max_digits=14, decimal_places=3)] | None = None
    unit: Annotated[str, StringConstraints(max_length=32)] | None = None
    unit_rate_paise: Annotated[int, Field(gt=0, le=1_00_00_000 * 100)] | None = None
    agreed_amount_paise: Annotated[int, Field(ge=0, le=1_00_00_000 * 100)] | None = None
    field_origin: FieldOrigin = "EXPLICIT"


class PaymentInput(Model):
    id: UUID = Field(default_factory=uuid4)
    amount_paise: Paise
    payment_method: Literal["CASH", "UPI", "BANK", "PLATFORM", "OTHER", "UNKNOWN"] = "UNKNOWN"
    claim_kind: Literal["RECEIPT", "ADVANCE", "PLATFORM_GROSS", "INCENTIVE", "DEDUCTION", "REFUND", "OTHER"] = "RECEIPT"
    financial_class: Literal["WORK_INCOME", "OTHER_INCOME", "LOAN_RECEIVED", "PERSONAL_TRANSFER", "REIMBURSEMENT", "UNCLASSIFIED"] = "WORK_INCOME"
    reported_status: Literal["REPORTED_RECEIVED", "PENDING", "FAILED", "UNKNOWN"] = "REPORTED_RECEIVED"
    paid_at: Moment | None = None
    reference: Annotated[str, StringConstraints(max_length=80)] | None = None


class AllocationInput(Model):
    id: UUID = Field(default_factory=uuid4)
    payment_claim_id: UUID
    work_line_item_id: UUID | None = None
    allocated_paise: Paise


class CaptureEnvelope(Model):
    client_request_id: UUID
    source_type: SourceType = "MANUAL"
    source_record_reference: Annotated[str, StringConstraints(max_length=200)] | None = None
    language: Literal["ta", "hi", "en"] | None = None
    captured_at: Moment
    content_text: Annotated[str, StringConstraints(max_length=4000)] | None = None
    raw_content_reference: Annotated[str, StringConstraints(max_length=500)] | None = None
    parsed_candidate: dict = Field(default_factory=dict)
    unresolved_fields: list[Annotated[str, StringConstraints(max_length=80)]] = Field(default_factory=list, max_length=40)


class PlatformSettlement(Model):
    base_earnings_paise: Annotated[int, Field(ge=0, le=1_00_00_000 * 100)]
    incentives_paise: Annotated[int, Field(ge=0, le=1_00_00_000 * 100)]
    gross_earnings_paise: Annotated[int, Field(ge=0, le=1_00_00_000 * 100)]
    deductions_paise: Annotated[int, Field(ge=0, le=1_00_00_000 * 100)]
    net_settlement_paise: Annotated[int, Field(ge=0, le=1_00_00_000 * 100)]

    @model_validator(mode="after")
    def amounts_reconcile(self):
        if self.base_earnings_paise + self.incentives_paise != self.gross_earnings_paise:
            raise ValueError("Platform gross must equal base earnings plus incentives")
        if self.gross_earnings_paise - self.deductions_paise != self.net_settlement_paise:
            raise ValueError("Platform net settlement must equal gross less deductions")
        return self


class WorkCaptureCreate(Model):
    envelope: CaptureEnvelope
    income_stream_id: UUID
    work_event_id: UUID
    counterparty: CounterpartyInput | None = None
    work_date: date | None = None
    due_date: date | None = None
    platform_settlement: PlatformSettlement | None = None
    completion_status: Literal["PLANNED", "IN_PROGRESS", "COMPLETED", "CANCELLED", "UNKNOWN"] = "UNKNOWN"
    line_items: Annotated[list[WorkLineInput], Field(min_length=1, max_length=40)]
    payments: list[PaymentInput] = Field(default_factory=list, max_length=40)
    allocations: list[AllocationInput] = Field(default_factory=list, max_length=100)


class WorkPaymentCreate(Model):
    envelope: CaptureEnvelope
    payment: PaymentInput
    allocated_paise: Paise
    work_line_item_id: UUID | None = None


class ExpenseCaptureCreate(Model):
    envelope: CaptureEnvelope
    income_stream_id: UUID | None = None
    amount_paise: Paise
    category: ShortLabel
    description: ShortLabel
    paid_at: Moment | None = None
    payment_method: Literal["CASH", "UPI", "BANK", "OTHER", "UNKNOWN"] = "UNKNOWN"


class MovementCaptureCreate(Model):
    envelope: CaptureEnvelope
    direction: Literal["IN", "OUT"]
    amount_paise: Paise
    category: Literal[
        "PERSONAL_TRANSFER", "OWN_TRANSFER", "CASH_DEPOSIT", "CASH_WITHDRAWAL",
        "LOAN", "REFUND", "COLLECTED_FOR_OTHER", "UNKNOWN",
    ]
    occurred_at: Moment | None = None
    description: Annotated[str, StringConstraints(max_length=240)] | None = None


class SimpleCaptureResult(Model):
    capture_id: UUID
    record_id: UUID
    outbox_event_id: UUID
    status: Literal["RECORDED", "AWAITING_ASSESSMENT"]


class EvidenceAttachResult(Model):
    evidence_id: UUID
    evidence_link_id: UUID
    fingerprint: str
    target_type: str
    target_id: UUID
    claim_version: int
    outbox_event_id: UUID


class ImportResult(Model):
    import_batch_id: UUID
    source_filename: str
    row_count: int
    status: Literal["NEEDS_REVIEW"]
    observation_ids: list[UUID]


class WorkCaptureResult(Model):
    capture_id: UUID
    work_event_id: UUID
    payment_claim_ids: list[UUID]
    allocation_claim_ids: list[UUID]
    legacy_transaction_ids: list[UUID]
    outbox_event_id: UUID
    agreed_amount_paise: int | None
    reported_received_paise: int
    outstanding_paise: int | None
    overpaid_paise: int
    data_completeness: Literal["COMPLETE", "INCOMPLETE"]
    handoff_status: Literal["AWAITING_ASSESSMENT"] = "AWAITING_ASSESSMENT"


class ReceivableView(Model):
    work_event_id: UUID
    income_stream_id: UUID
    counterparty_name: str | None
    description: str
    work_date: date | None
    completion_status: str
    agreed_amount_paise: int | None
    reported_received_paise: int
    outstanding_paise: int | None
    data_completeness: Literal["COMPLETE", "INCOMPLETE"]

