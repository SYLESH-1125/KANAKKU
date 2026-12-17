from datetime import date

import pytest

from app.ingestion.documents.receipt_parser import Line, parse_receipt

TODAY = date(2026, 12, 14)


def read(*lines: str | tuple[str, int]):
    return parse_receipt(
        [Line(x, 40) if isinstance(x, str) else Line(*x) for x in lines], today=TODAY
    )


GOOGLE_PAY = (
    "From Lakshmi R",
    ("₹500", 130),
    "Completed",
    "13 Dec 2026, 10:05 am",
    "State Bank of India 4321",
    "UPI transaction ID",
    "634712345678",
    "To: MEENA S",
    "Google Pay • meena@oksbi",
    "From: LAKSHMI R (Bank of Baroda)",
)


def test_reads_a_google_pay_receipt():
    r = read(*GOOGLE_PAY)
    assert r.amount_paise == 50000
    assert r.paid_on == date(2026, 12, 13)
    assert r.reference == "634712345678"
    assert r.outcome == "SUCCESS"
    assert r.method == "UPI"
    assert r.payer == "Lakshmi R"
    assert r.payee == "MEENA S"


def test_reads_a_phonepe_receipt():
    r = read(
        "Transaction Successful",
        "10:05 am on 13 Dec 2026",
        "Received from",
        "Lakshmi R",
        "₹1,250",
        "Transaction ID",
        "T2612131005123456789012",
        "Credited to",
        "XXXXXXXX4321",
        "UTR: 634712345679",
    )
    assert (r.amount_paise, r.reference, r.received) == (125000, "634712345679", True)
    assert r.payer == "Lakshmi R"
    assert r.payee is None
    assert r.method == "UPI"


def test_a_customers_own_screenshot_is_not_assumed_to_be_the_workers_spending():
    r = read("Paid to MEENA S", "₹500", "Completed", "From: LAKSHMI R")
    assert r.received is None
    assert (r.payer, r.payee) == ("LAKSHMI R", "MEENA S")


@pytest.mark.parametrize(
    ("words", "outcome"),
    [
        ("Payment Failed", "FAILED"),
        ("Transaction unsuccessful", "FAILED"),
        ("Payment declined", "FAILED"),
        ("Amount reversed", "FAILED"),
        ("Payment pending", "PENDING"),
        ("Processing", "PENDING"),
        ("Payment Successful", "SUCCESS"),
        ("Hello", "UNKNOWN"),
    ],
)
def test_outcome(words, outcome):
    assert read(words, "₹500").outcome == outcome


def test_failure_wins_over_any_other_word_on_the_page():
    assert read("Paid to Meena", "Completed", "Payment failed", "₹500").outcome == "FAILED"


@pytest.mark.parametrize(
    ("text", "paise"),
    [
        ("₹500", 50000),
        ("Rs. 1,250.50", 125050),
        ("INR 1,00,000.00", 10000000),
        ("₹ 45.5", 4550),
        ("₹0", None),
        ("₹5,00,00,000", None),
        ("500", None),
    ],
)
def test_amount(text, paise):
    assert read(text).amount_paise == paise


def test_the_large_amount_is_used_and_balance_and_cashback_are_not():
    r = read(("₹500", 130), "Available balance ₹9,000", ("Cashback ₹10", 200), "Fee ₹2")
    assert r.amount_paise == 50000


def test_two_different_amounts_of_the_same_size_are_left_for_the_worker():
    assert read("₹500", "₹700").amount_paise is None


@pytest.mark.parametrize(
    "text",
    [
        "13 Dec 2026, 10:05 am",
        "13 December 2026",
        "Dec 13, 2026",
        "13Dec2026,10:05am",
        "13/12/2026",
        "13-12-26",
        "2026-12-13",
        "13 Dec'26",
    ],
)
def test_dates(text):
    assert read(text).paid_on == date(2026, 12, 13)


@pytest.mark.parametrize("text", ["31/02/2026", "13 Dec 2027", "99 Dec 2026", "1234567890"])
def test_impossible_and_future_dates_are_not_used(text):
    assert read(text).paid_on is None


def test_a_phone_number_is_not_taken_as_the_bank_reference():
    assert read("₹500", "919876543210", "Completed").reference is None


def test_a_bank_transfer_reference_is_read():
    r = read("NEFT transfer successful", "UTR: SBIN526347123456", "₹500")
    assert (r.reference, r.method) == ("SBIN526347123456", "BANK")


def test_nothing_useful_gives_nothing():
    r = read("Good morning")
    assert r.amount_paise is r.paid_on is r.reference is r.payer is r.payee is None


# What the reader really got from a Google Pay screenshot: the large ₹ sign was lost and a mark
# landed inside the year.
GOOGLE_PAY_AS_READ = (
    ("From SYLESH PAVENDAN", 42),
    ("+91 6012", 47),
    ("8,000", 166),
    ("Completed", 48),
    ("19Sept 2:026,7:00 pm", 49),
    ("IndianOverseas Bank4336", 42),
    ("UPI transactionID", 45),
    ("626227439690", 40),
    ("To: MARIA MEGHA", 40),
    ("From: SYLESH P (State Bamkof India)", 43),
    ("Google Pay", 54),
)


def test_a_google_pay_receipt_read_without_its_rupee_sign():
    r = read(*GOOGLE_PAY_AS_READ)
    assert r.amount_paise == 800000
    assert r.paid_on == date(2026, 9, 19)
    assert r.received is True
    assert (r.payer, r.payee) == ("SYLESH PAVENDAN", "MARIA MEGHA")


def test_a_bare_number_counts_only_when_it_stands_out_by_its_size():
    assert read(("8,000", 60), ("Completed", 48), ("To: MEENA", 40)).amount_paise is None
    assert read(("8,000", 160), ("+91 98765 43210", 40)).amount_paise == 800000
    assert read(("919876543210", 160), ("Completed", 40)).amount_paise is None


def test_a_rupee_amount_wins_over_a_bare_number():
    assert read(("8,000", 160), ("Paid ₹500", 40)).amount_paise == 50000


@pytest.mark.parametrize("text", ["19 Sept 2:026", "19 Sept 2.026", "19 Sep 2026"])
def test_a_mark_misread_inside_the_year_is_ignored(text):
    assert read(text).paid_on == date(2026, 9, 19)
