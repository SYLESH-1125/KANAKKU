from datetime import date

from app.ingestion.whatsapp.message_parser import parse_message, read_amount, read_day

TODAY = date(2026, 12, 15)


def test_a_plain_payment_message():
    facts = parse_message("500 blouse stitching from Lakshmi cash", TODAY)
    assert facts.amount_paise == 50_000
    assert facts.description == "blouse stitching"
    assert facts.customer_name == "Lakshmi"
    assert facts.payment_method == "CASH"
    assert facts.direction == "IN"
    assert facts.occurred_on is None and "occurred_on" not in facts.said


def test_rupee_signs_commas_days_and_spending():
    facts = parse_message("paid ₹1,250.50 to Ravi Kumar for thread 12/12 gpay", TODAY)
    assert facts.amount_paise == 125_050
    assert facts.customer_name == "Ravi Kumar"
    assert facts.direction == "OUT"
    assert facts.occurred_on == date(2026, 12, 12)
    assert facts.payment_method == "UPI"
    assert facts.description == "thread"


def test_a_day_is_not_taken_for_the_amount():
    facts = parse_message("blouse 15/12 300", TODAY)
    assert facts.amount_paise == 30_000
    assert facts.occurred_on == TODAY


def test_two_amounts_are_asked_about_not_guessed():
    facts = parse_message("blouse 300 and saree 450", TODAY)
    assert facts.amount_paise is None
    assert facts.several_amounts


def test_a_phone_number_is_not_an_amount():
    assert parse_message("call 9876543210", TODAY).amount_paise is None


def test_part_payments_and_words_in_other_languages():
    facts = parse_message("advance 200 இன்று காசு", TODAY)
    assert facts.part_payment
    assert facts.occurred_on == TODAY
    assert facts.payment_method == "CASH"


def test_single_answers():
    assert read_amount("₹450") == 45_000
    assert read_amount("450") == 45_000
    assert read_amount("blouse") is None
    assert read_day("yesterday", TODAY) == date(2026, 12, 14)
    # A day later in the year, with no year written, means last year.
    assert read_day("20/12", TODAY) == date(2025, 12, 20)
    assert read_day("31/02", TODAY) is None
    assert read_day("1/1/2027", TODAY) is None
