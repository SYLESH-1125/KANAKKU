from app.services.stage1_rules import interpret_financial_text
from scripts.evaluate_financial_interpretation import build_cases


def test_synthetic_evaluation_corpus_has_separate_family_heldout_set():
    cases = build_cases()
    assert len(cases) == 100
    development_families = {case.family for case in cases if case.split == "development"}
    heldout_families = {case.family for case in cases if case.split == "heldout"}
    assert len(heldout_families) == 5
    assert not development_families & heldout_families


def test_rules_corpus_holds_the_no_receipt_safety_examples():
    cases = [case for case in build_cases() if case.received_paise == 0]
    assert len(cases) == 52


def test_safety_corpus_does_not_emit_receipt_for_nonincome_contexts():
    cases = [case for case in build_cases() if case.received_paise == 0]
    for case in cases:
        candidate = interpret_financial_text(case.text)
        received = sum(
            payment.amount_paise
            for payment in candidate.payments
            if payment.status == "REPORTED_RECEIVED" and payment.direction != "OUT"
        )
        assert received == 0, (case.family, case.text, received)
