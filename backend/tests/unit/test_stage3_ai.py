from types import SimpleNamespace
import asyncio

from app.services import stage3_ai


def test_local_explanation_rejects_invented_amount(monkeypatch):
    settings = SimpleNamespace(enable_ollama=True, ollama_model='gemma4:e4b',
                               ollama_keep_alive='5m', ai_timeout_seconds=5, ollama_url='http://127.0.0.1:11434')
    monkeypatch.setattr(stage3_ai, '_post_json', lambda *args: {'message': {'content': 'You earned ₹9000 more.'}})
    grounded = {'answer': 'Recorded receipts: ₹100.00.', 'supporting_work_ids': ['a']}
    result = asyncio.run(stage3_ai.explain('எவ்வளவு சம்பாதித்தேன்?', grounded, settings))
    assert result['answer'] == grounded['answer']
    assert result['explanation_source'] == 'DETERMINISTIC'
    monkeypatch.setattr(stage3_ai, '_post_json', lambda *args: {'message': {'content': 'Review your recorded payments.'}})
    result = asyncio.run(stage3_ai.explain('How much?', grounded, settings))
    assert result['explanation_source'] == 'LOCAL_MODEL_VALIDATED'
