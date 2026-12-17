from app.services.stage1_rules import interpret_financial_text, normalize_text


def test_tailor_split_receipt_extracts_roles_without_inventing_due_date():
    candidate = interpret_financial_text(
        "Lakshmi three blouse stitch pannanga, total 1500 rupees, received 500 cash and 400 GPay, balance next week"
    )
    assert candidate.intent == "record_work_and_payment"
    assert candidate.quantity == 3
    assert candidate.agreed_amount_paise == 150_000
    assert [(p.amount_paise, p.payment_method) for p in candidate.payments] == [
        (50_000, "CASH"),
        (40_000, "UPI"),
    ]
    assert candidate.due_date_phrase == "next week"
    assert "due_date" in candidate.unresolved_fields


def test_written_english_money_numbers_are_extracted():
    candidate = interpret_financial_text("Blouse work total fifteen hundred rupees, received five hundred cash")
    assert candidate.agreed_amount_paise == 150_000
    assert [(p.amount_paise, p.payment_method) for p in candidate.payments] == [(50_000, "CASH")]


def test_tamil_number_words_and_cash_are_recognized():
    candidate = interpret_financial_text("தையல் வேலை மொத்தம் ஆயிரத்து ஐநூறு, கிடைத்தது ஐநூறு காசு")
    assert candidate.agreed_amount_paise == 150_000
    assert [(p.amount_paise, p.payment_method) for p in candidate.payments] == [(50_000, "CASH")]


def test_negated_payment_does_not_become_received_income():
    candidate = interpret_financial_text("Blouse work total 1000, not paid yet")
    assert candidate.intent == "record_receivable"
    assert candidate.agreed_amount_paise == 100_000
    assert candidate.payments == []


def test_received_part_and_unpaid_balance_keeps_the_received_part():
    candidate = interpret_financial_text("Blouse work total 1000, received 500 cash, rest not paid yet")
    assert [(p.amount_paise, p.payment_method) for p in candidate.payments] == [(50_000, "CASH")]
    assert candidate.intent == "record_work_and_payment"


def test_overpayment_is_flagged_for_clarification():
    candidate = interpret_financial_text("Alteration total 1000, received 500 cash and 700 UPI")
    assert "received_exceeds_agreed" in candidate.conflicting_fields
    assert candidate.clarification_candidates


def test_cash_deposit_is_not_classified_as_work_income():
    candidate = interpret_financial_text("Deposited 1200 cash into my bank account")
    assert candidate.intent == "record_money_movement"
    assert candidate.payments == []


def test_unicode_and_whitespace_are_normalized():
    assert normalize_text("  ₹1,500\u00a0cash  ") == "₹1,500 cash"
