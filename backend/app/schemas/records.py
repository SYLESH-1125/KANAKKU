from datetime import date
from typing import Annotated, Literal
from uuid import UUID

from pydantic import Field, StringConstraints

from app.schemas.account import Phone, Profile
from app.schemas.base import Model, Moment

Paise = Annotated[int, Field(gt=0, le=1_00_00_000 * 100)]
Fingerprint = Annotated[str, StringConstraints(pattern=r"^[0-9a-f]{64}$")]
FileName = Annotated[str, StringConstraints(pattern=r"^[0-9a-f]{64}\.(png|jpg|webp|pdf)$")]
Name = Annotated[str, Field(max_length=60)]
Language = Literal["ta", "hi", "en"]


class Transaction(Model):
    id: UUID
    public_id: Annotated[str, StringConstraints(pattern=r"^KNK-[0-9A-Z]{4}-[0-9A-Z]{4}$")]
    direction: Literal["IN", "OUT"]
    source: Literal["MANUAL", "RECEIPT", "WHATSAPP"]
    recorded_at: Moment


class Version(Model):
    version: Annotated[int, Field(ge=1, le=10_000)]
    amount_paise: Paise
    occurred_on: date
    description: Annotated[str, Field(min_length=1, max_length=120)]
    payment_method: Literal["CASH", "UPI", "BANK", "OTHER"]
    category: Literal[
        "WORK_INCOME",
        "OTHER_INCOME",
        "LOAN_RECEIVED",
        "LOAN_REPAYMENT",
        "PERSONAL_TRANSFER",
        "REIMBURSEMENT",
        "BUSINESS_EXPENSE",
        "HOUSEHOLD_EXPENSE",
    ]
    customer_name: Name | None
    customer_phone: Phone | None
    work_type: Name | None
    ordered_on: date | None
    completed_on: date | None
    repeat_customer: bool | None
    part_payment: bool
    notes: Annotated[str, Field(max_length=300)] | None
    cancelled: bool
    reason: Annotated[str, Field(max_length=120)] | None
    created_at: Moment


class Acknowledgement(Model):
    version: Annotated[int, Field(ge=1, le=10_000)]
    method: Literal["WORKER_PHONE_TAP", "WORKER_PHONE_SIGNATURE", "CUSTOMER_LINK"]
    outcome: Literal["AGREED", "DISAGREED"]
    language: Language
    signature: Annotated[str, Field(max_length=25_000)] | None
    work_done: bool | None
    amount_right: bool | None
    paid: bool | None
    paid_paise: Annotated[int, Field(ge=0, le=1_00_00_000 * 100)] | None
    answered_at: Moment
    # Codes for who answered a customer link. Only the server makes them.
    confirmer: Annotated[str, Field(max_length=32)] | None = None
    device: Annotated[str, Field(max_length=32)] | None = None


class Receipt(Model):
    fingerprint: Fingerprint
    file_name: FileName
    read_amount_paise: Paise | None
    read_paid_on: date | None
    read_reference: Annotated[str, Field(max_length=40)] | None
    read_outcome: Literal["SUCCESS", "UNKNOWN"]
    added_at: Moment


class Bill(Model):
    fingerprint: Fingerprint
    file_name: FileName
    added_at: Moment


class Record(Model):
    """One record with its whole history. It is always sent and received complete."""

    transaction: Transaction
    versions: Annotated[list[Version], Field(min_length=1, max_length=200)]
    acknowledgements: Annotated[list[Acknowledgement], Field(max_length=100)]
    receipt: Receipt | None
    bill: Bill | None


class ProfileCopy(Model):
    data: Profile
    updated_at: Moment


class SyncRequest(Model):
    """What changed on the phone, and the last change it already has from the server."""

    cursor: Annotated[int, Field(ge=0)]
    records: Annotated[list[Record], Field(max_length=20)]
    profile: ProfileCopy | None


class SyncReply(Model):
    cursor: int
    records: list[Record]
    has_more: bool
    profile: ProfileCopy | None
    """Set only when the server has newer answers than the phone."""
    wanted_files: list[str]
    """Photos the server does not have yet."""
