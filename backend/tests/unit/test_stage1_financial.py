from uuid import uuid4

import pytest

from app.schemas.stage1 import AllocationInput, PaymentInput, WorkLineInput
from app.services.stage1 import calculate_settlement


def line(amount: int | None) -> WorkLineInput:
    return WorkLineInput(service_label="Blouse stitching", agreed_amount_paise=amount)


def payment(amount: int, status: str = "REPORTED_RECEIVED") -> PaymentInput:
    return PaymentInput(amount_paise=amount, reported_status=status)


def allocation(payment_id, amount: int) -> AllocationInput:
    return AllocationInput(payment_claim_id=payment_id, allocated_paise=amount)


def test_partial_cash_and_upi_payment_preserves_outstanding_balance():
    cash, upi = payment(50_000), payment(40_000)
    result = calculate_settlement(
        [line(150_000)], [cash, upi], [allocation(cash.id, 50_000), allocation(upi.id, 40_000)]
    )
    assert result == (150_000, 90_000, 60_000, 0, "COMPLETE")


def test_unknown_agreed_amount_does_not_become_zero_or_zero_balance():
    receipt = payment(30_000)
    result = calculate_settlement([line(None)], [receipt], [allocation(receipt.id, 30_000)])
    assert result == (None, 30_000, None, 0, "INCOMPLETE")


def test_pending_payment_does_not_reduce_outstanding_balance():
    pending = payment(50_000, "PENDING")
    result = calculate_settlement([line(120_000)], [pending], [allocation(pending.id, 50_000)])
    assert result == (120_000, 0, 120_000, 0, "COMPLETE")


def test_overpayment_is_reported_without_rewriting_claim_amounts():
    cash, upi = payment(50_000), payment(70_000)
    result = calculate_settlement(
        [line(100_000)], [cash, upi], [allocation(cash.id, 50_000), allocation(upi.id, 70_000)]
    )
    assert result == (100_000, 120_000, 0, 20_000, "COMPLETE")


def test_unknown_payment_ids_do_not_contribute_to_reported_receipts():
    result = calculate_settlement([line(100_000)], [], [allocation(uuid4(), 40_000)])
    assert result == (100_000, 0, 100_000, 0, "COMPLETE")


def test_schema_rejects_zero_payment_amount():
    with pytest.raises(ValueError):
        PaymentInput(amount_paise=0)
