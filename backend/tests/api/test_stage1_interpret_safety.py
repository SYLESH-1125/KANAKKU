import pytest


def test_complete_split_payment_is_fast_but_missing_work_value_is_not_safe(client, log_in):
    headers = log_in()
    complete = client.post(
        "/api/v1/stage1/interpret/text",
        headers=headers,
        json={"text": "Nila dress alteration-ku 1000 rupees. 400 cash kuduthanga, 200 GPay pannanga, balance 400 innum varala.", "language": "ta"},
    )
    assert complete.status_code == 200
    result = complete.json()
    assert result["provider"] == "RULES"
    assert result["safeForWorkCapture"] is True
    assert result["candidate"]["agreedAmountPaise"] == 100000
    assert [(payment["amountPaise"], payment["paymentMethod"]) for payment in result["candidate"]["payments"]] == [
        (40000, "CASH"), (20000, "UPI")
    ]

    incomplete = client.post(
        "/api/v1/stage1/interpret/text",
        headers=headers,
        json={"text": "Nila blouse stitching, cash 400 received.", "language": "en"},
    )
    assert incomplete.status_code == 200
    result = incomplete.json()
    assert result["candidate"]["agreedAmountPaise"] is None
    assert result["safeForWorkCapture"] is False
    assert result["reviewReasons"]


def test_incomplete_spoken_work_returns_serialized_actionable_draft(client, log_in):
    response = client.post(
        "/api/v1/stage1/interpret/text",
        headers=log_in(),
        json={"text": "Lakshmi blouse stitching 5000 rupees", "language": "en"},
    )
    assert response.status_code == 200
    result = response.json()
    assert result["candidate"]["agreedAmountPaise"] is None
    assert result["safeForWorkCapture"] is False
    assert result["reviewReasons"]
    assert response.headers["content-type"].startswith("application/json")


def test_web_voice_correlation_header_is_allowed(client):
    response = client.options(
        "/api/v1/stage1/voice/transcribe",
        headers={
            "Origin": "http://localhost:8082",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "authorization,content-type,x-voice-request-id,x-speaking-language,x-app-language",
        },
    )
    assert response.status_code == 200
    assert "x-voice-request-id" in response.headers["access-control-allow-headers"].lower()
    assert "x-speaking-language" in response.headers["access-control-allow-headers"].lower()


@pytest.mark.parametrize("speaking,effective", [("en", "en"), ("ta", "ta"), ("mixed", "ta")])
def test_voice_route_passes_selected_speaking_mode_to_asr(client, log_in, monkeypatch, speaking, effective):
    from app.api import stage1

    observed = []

    async def fake_transcribe(_data, _filename, _settings, _request_id, selected, app_locale):
        observed.append((selected, app_locale))
        return {"transcript": "Synthetic speech", "language": effective, "speakingLanguage": selected,
                "effectiveLanguage": effective, "languageReviewRequired": False,
                "durationSeconds": 2, "provider": "faster_whisper", "model": "small", "requiresWorkerReview": True}

    monkeypatch.setattr(stage1, "transcribe_audio", fake_transcribe)
    response = client.post("/api/v1/stage1/voice/transcribe", headers={**log_in(),
        "X-Speaking-Language": speaking, "X-App-Language": "en"},
        files={"file": ("synthetic.wav", b"RIFFxxxxWAVE", "audio/wav")})
    assert response.status_code == 200
    assert observed == [(speaking, "en")]
    assert response.json()["effectiveLanguage"] == effective
