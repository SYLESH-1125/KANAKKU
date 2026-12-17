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
    candidate, provider, fallback = asyncio.run(
        ai_interpretation.interpret_text(
            "From Lakshmi blouse stitching total 1000 received 500 cash", settings
        )
    )
    assert provider == "RULES"
    assert fallback is None
    assert candidate.agreed_amount_paise == 100_000


def test_local_provider_failure_keeps_rules_candidate_for_manual_review(monkeypatch):
    async def unavailable(*_args, **_kwargs):
        raise ProviderFailure("provider_unavailable")

    monkeypatch.setattr(ai_interpretation, "interpret_with_ollama", unavailable)
    settings = Settings(_env_file=None, enable_groq=False, enable_ollama=True)
    candidate, provider, fallback = asyncio.run(
        ai_interpretation.interpret_text("Lakshmi alteration work for 500", settings)
    )
    assert provider == "RULES"
    assert fallback == "provider_unavailable"
    assert candidate.agreed_amount_paise is None


def test_model_merge_does_not_replace_deterministic_amounts():
    rules = InterpretationCandidate(
        intent="record_work_and_payment", agreed_amount_paise=150_000, agreed_amount_origin="EXTRACTED"
    )
    model = InterpretationCandidate(intent="record_work_and_payment", agreed_amount_paise=100_000)
    merged = ai_interpretation._merge_candidates(rules, model)
    assert merged.agreed_amount_paise == 150_000


def test_unresolved_unknown_intent_can_use_model_output(monkeypatch):
    async def extracted(*_args, **_kwargs):
        return InterpretationCandidate(intent="record_work", work_description="blouse stitching")

    monkeypatch.setattr(ai_interpretation, "interpret_with_ollama", extracted)
    settings = Settings(_env_file=None, enable_ollama=True)
    candidate, provider, fallback = asyncio.run(ai_interpretation.interpret_text("some mixed Tamil voice", settings))
    assert provider == "OLLAMA"
    assert fallback is None
    assert candidate.intent == "record_work"
