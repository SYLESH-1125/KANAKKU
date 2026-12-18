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


def test_nila_mixed_language_split_and_future_balance():
    candidate = interpret_financial_text(
        "Nila dress alteration-ku 1000 rupees. 400 cash kuduthanga, "
        "200 GPay pannanga, balance 400 innum varala."
    )
    assert candidate.customer_name == "Nila"
    assert candidate.agreed_amount_paise == 100_000
    assert [(p.amount_paise, p.payment_method) for p in candidate.payments] == [
        (40_000, "CASH"), (20_000, "UPI"),
    ]
    assert all(p.status == "REPORTED_RECEIVED" for p in candidate.payments)
    assert candidate.agreed_amount_paise - sum(p.amount_paise for p in candidate.payments) == 40_000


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


def test_family_transfer_is_not_work_income():
    candidate = interpret_financial_text("Received 1000 from my family as a personal transfer")
    assert candidate.intent == "record_money_movement"
    assert candidate.payments == []
    assert candidate.agreed_amount_paise is None


def test_money_collected_for_another_party_is_not_income():
    candidate = interpret_financial_text("Collected 900 on behalf of the merchant")
    assert candidate.intent == "record_money_movement"
    assert candidate.payments == []


def test_deposit_and_work_amount_context_does_not_create_receipt_claim():
    candidate = interpret_financial_text("Deposited 1200 cash into my bank account")
    assert candidate.intent == "record_money_movement"
    assert candidate.agreed_amount_paise is None
    assert candidate.payments == []


def test_future_balance_is_not_reported_as_received():
    candidate = interpret_financial_text("Blouse work total 1000, balance 600 next week")
    assert candidate.intent == "record_receivable"
    assert candidate.agreed_amount_paise == 100_000
    assert candidate.payments == []
    assert candidate.payment_direction == "UNKNOWN"


def test_asr_style_due_amount_after_received_split_is_not_a_receipt():
    candidate = interpret_financial_text(
        "Lakshmi Blau's stitching total 1500 rupees. Received 500 cash and 400 UPI. "
        "600 is due next week."
    )
    assert candidate.agreed_amount_paise == 150_000
    assert [(p.amount_paise, p.payment_method) for p in candidate.payments] == [
        (50_000, "CASH"), (40_000, "UPI")
    ]
    assert candidate.due_date_phrase == "next week"
    assert "due_date" in candidate.unresolved_fields


def test_paid_amount_with_following_remaining_balance_stays_split():
    candidate = interpret_financial_text(
        "Cooperative paid 1200 for milk; 800 remains from 2000"
    )
    assert candidate.agreed_amount_paise == 200_000
    assert [(p.amount_paise, p.payment_method) for p in candidate.payments] == [
        (120_000, "UNKNOWN")
    ]


def test_expense_has_out_direction_and_no_payment_claim():
    candidate = interpret_financial_text("Spent 300 rupees on petrol")
    assert candidate.intent == "record_expense"
    assert candidate.payment_direction == "OUT"
    assert candidate.economic_purpose == "BUSINESS_EXPENSE"
    assert candidate.payments == []


def test_tamil_romanized_cash_alias_is_preserved():
    candidate = interpret_financial_text("Alteration total 500, received 500 rokkam")
    assert candidate.payments[0].payment_method == "CASH"


def test_unicode_and_whitespace_are_normalized():
    assert normalize_text("  ₹1,500\u00a0cash  ") == "₹1,500 cash"


def test_loan_proceeds_are_not_work_income():
    candidate = interpret_financial_text("Received a loan of 5000")
    assert candidate.intent == "record_money_movement"
    assert candidate.economic_purpose == "LOAN"
    assert candidate.payments == []


def test_romanized_expense_is_not_a_receipt():
    candidate = interpret_financial_text("Petrol ku 300 rokkam selavu panninen")
    assert candidate.intent == "record_expense"
    assert candidate.payment_direction == "OUT"
    assert candidate.payments == []


def test_tamil_deferred_balance_is_not_received():
    candidate = interpret_financial_text("தையல் வேலை 1000, மீதி 600 நாளைக்கு தருவாங்க")
    assert candidate.intent == "record_receivable"
    assert candidate.payments == []


def test_unattributed_generic_credit_stays_unclassified():
    candidate = interpret_financial_text("There is a credit of 500, source and purpose unknown")
    assert candidate.intent == "record_money_movement"
    assert candidate.economic_purpose == "UNKNOWN"
    assert candidate.payments == []


def test_mixed_tamil_english_split_receipt_and_unreceived_balance():
    candidate = interpret_financial_text(
        "Lakshmi blouse stitching-ku 1500 rupees. 500 cash kuduthanga, "
        "400 GPay pannanga, balance 600 innum varala."
    )
    assert candidate.intent == "record_work_and_payment"
    assert candidate.customer_name == "Lakshmi"
    assert candidate.agreed_amount_paise == 150000
    assert candidate.agreed_amount_origin == "DERIVED"
    assert [(payment.amount_paise, payment.payment_method) for payment in candidate.payments] == [
        (50000, "CASH"), (40000, "UPI")]
    assert candidate.agreed_amount_paise - sum(payment.amount_paise for payment in candidate.payments) == 60000
    assert not candidate.conflicting_fields


def test_english_spoken_split_payment_text_keeps_two_receipts():
    candidate = interpret_financial_text(
        "I stitched a blouse for Lakshmi for 1500 rupees. "
        "I received 500 cash and 400 through GPay. 600 is still pending."
    )
    assert candidate.customer_name == "Lakshmi"
    assert candidate.agreed_amount_paise == 150000
    assert [(payment.amount_paise, payment.payment_method) for payment in candidate.payments] == [
        (50000, "CASH"), (40000, "UPI")]
    assert candidate.agreed_amount_paise - sum(payment.amount_paise for payment in candidate.payments) == 60000


def test_repeated_equal_payment_values_are_not_automatically_duplicates():
    candidate = interpret_financial_text("Blouse stitching total 800 received 400 cash and 400 cash")
    assert [payment.amount_paise for payment in candidate.payments] == [40000, 40000]
    assert "duplicate_amount_roles" not in candidate.conflicting_fields
