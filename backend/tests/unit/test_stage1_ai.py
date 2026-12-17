import asyncio

from app.core.config import Settings
from app.schemas.interpretation import InterpretationCandidate
from app.services import ai_interpretation
from app.services.ai_interpretation import ProviderFailure


def test_resolved_text_uses_rules_without_calling_ollama(monkeypatch):
    async def unexpected(*_args, **_kwargs):
        raise AssertionError("resolved candidate should not call a model")

    monkeypatch.setattr(ai_interpretation, "interpret_with_ollama", unexpected)
    settings = Settings(_env_file=None)
    candidate, provider, fallback, raw, issues, model_used = asyncio.run(
        ai_interpretation.interpret_text(
            "From Lakshmi blouse stitching total 1000 received 500 cash", settings
        )
    )
    assert provider == "RULES"
    assert fallback is None
    assert candidate.agreed_amount_paise == 100_000
    assert raw is None and issues == [] and model_used is None


def test_local_provider_failure_keeps_rules_candidate_for_manual_review(monkeypatch):
    async def unavailable(*_args, **_kwargs):
        raise ProviderFailure("provider_unavailable")

    monkeypatch.setattr(ai_interpretation, "interpret_with_ollama", unavailable)
    settings = Settings(_env_file=None, enable_groq=False, enable_ollama=True)
    candidate, provider, fallback, raw, issues, model_used = asyncio.run(
        ai_interpretation.interpret_text("Lakshmi alteration work for 500", settings)
    )
    assert provider == "RULES"
    assert fallback == "provider_unavailable"
    assert candidate.agreed_amount_paise is None
    assert raw is None and issues == [] and model_used is None


def test_model_merge_does_not_replace_deterministic_amounts():
    rules = InterpretationCandidate(
        intent="record_work_and_payment", agreed_amount_paise=150_000, agreed_amount_origin="EXTRACTED"
    )
    model = InterpretationCandidate(intent="record_work_and_payment", agreed_amount_paise=100_000)
    merged = ai_interpretation._merge_candidates(rules, model)
    assert merged.agreed_amount_paise == 150_000


def test_model_payments_cannot_turn_deterministic_transfer_into_income():
    rules = InterpretationCandidate(intent="record_money_movement")
    model = InterpretationCandidate(
        intent="record_work_and_payment",
        agreed_amount_paise=100_000,
        payments=[{"amountPaise": 100_000, "paymentMethod": "UPI", "status": "REPORTED_RECEIVED"}],
    )
    merged = ai_interpretation._merge_candidates(rules, model)
    assert merged.intent == "record_money_movement"
    assert merged.agreed_amount_paise is None
    assert merged.payments == []


def test_model_hallucinated_one_rupee_payment_is_blocked_and_preserved_raw():
    text = "Balance paid; which job was settled?"
    rules = ai_interpretation.interpret_financial_text(text)
    raw = InterpretationCandidate(
        intent="settle_existing_receivable",
        payments=[{"amountPaise": 100, "paymentMethod": "CASH", "status": "REPORTED_RECEIVED"}],
    )
    safe, issues = ai_interpretation.validate_model_candidate(text, rules, raw)
    assert raw.payments[0].amount_paise == 100
    assert "model_payment_amount_not_present_in_source" in issues
    assert safe.payments == []


def test_model_cannot_turn_future_receivable_into_received_payment():
    text = "Blouse work total 1000, balance 600 next week"
    rules = ai_interpretation.interpret_financial_text(text)
    raw = InterpretationCandidate(
        intent="record_receivable",
        agreed_amount_paise=100_000,
        payments=[{"amountPaise": 60_000, "paymentMethod": "UNKNOWN", "status": "REPORTED_RECEIVED"}],
    )
    safe, issues = ai_interpretation.validate_model_candidate(text, rules, raw)
    assert safe.intent == "record_receivable"
    assert safe.agreed_amount_paise == 100_000
    assert safe.payments == []
    assert "model_receipts_conflict_with_nonreceipt_context" in issues


def test_non_income_contexts_cannot_persist_model_payment_rows():
    cases = [
        "Spent 300 rupees on petrol",
        "Received 2000 as a personal gift from my family",
        "Deposited 1200 cash into my bank account",
        "Collected 900 on behalf of the merchant",
        "Moved 1500 from my savings account to my other account",
    ]
    for text in cases:
        rules = ai_interpretation.interpret_financial_text(text)
        raw = InterpretationCandidate(
            intent="record_work_and_payment",
            payments=[{"amountPaise": 30_000, "paymentMethod": "UPI", "status": "REPORTED_RECEIVED"}],
        )
        safe, issues = ai_interpretation.validate_model_candidate(text, rules, raw)
        assert safe.payments == [], (text, safe.payments)
        assert raw.payments, "Preserve raw extraction for traceability"
        assert issues, "Unsafe extraction must be visible to the reviewer"


def test_unknown_receivable_settlement_amount_stays_unknown():
    text = "Balance paid against my old blouse work"
    rules = ai_interpretation.interpret_financial_text(text)
    raw = InterpretationCandidate(
        intent="settle_existing_receivable",
        payments=[{"amountPaise": 100, "paymentMethod": "UNKNOWN", "status": "REPORTED_RECEIVED"}],
    )
    safe, issues = ai_interpretation.validate_model_candidate(text, rules, raw)
    assert safe.payments == []
    assert "model_payment_amount_not_present_in_source" in issues


def test_deterministic_split_receipts_preserve_each_amount_and_method():
    text = "Lakshmi blouse stitching total 1500, received 500 cash and 400 GPay"
    rules = ai_interpretation.interpret_financial_text(text)
    raw = InterpretationCandidate(intent="record_work_and_payment")
    safe, issues = ai_interpretation.validate_model_candidate(text, rules, raw)
    assert [(row.amount_paise, row.payment_method) for row in safe.payments] == [
        (50_000, "CASH"), (40_000, "UPI")
    ]
    assert issues == []


def test_model_abstention_does_not_conflict_with_resolved_rule_intent():
    text = "Lakshmi blouse stitching total 1500, received 500 cash and 400 GPay"
    rules = ai_interpretation.interpret_financial_text(text)
    raw = InterpretationCandidate(intent="unknown")
    safe, issues = ai_interpretation.validate_model_candidate(text, rules, raw)
    assert safe.intent == rules.intent
    assert [(row.amount_paise, row.payment_method) for row in safe.payments] == [
        (50_000, "CASH"), (40_000, "UPI")
    ]
    assert "model_intent_conflicts_with_deterministic_context" not in issues


def test_gemma_is_primary_and_qwen_is_failure_fallback():
    settings = Settings(_env_file=None)
    assert settings.ollama_model == "gemma4:e4b"
    assert settings.ollama_fallback_model == "qwen3.5:4b"


def test_unresolved_unknown_intent_can_use_model_output(monkeypatch):
    async def extracted(*_args, **_kwargs):
        return InterpretationCandidate(intent="record_work", work_description="blouse stitching")

    monkeypatch.setattr(ai_interpretation, "interpret_with_ollama", extracted)
    settings = Settings(_env_file=None, enable_ollama=True)
    candidate, provider, fallback, raw, issues, model_used = asyncio.run(ai_interpretation.interpret_text("some mixed Tamil voice", settings))
    assert provider == "OLLAMA"
    assert fallback is None
    assert candidate.intent == "record_work"
    assert raw is not None and not issues and model_used == settings.ollama_model
