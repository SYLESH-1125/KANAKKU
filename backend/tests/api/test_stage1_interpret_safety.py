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


def test_web_voice_correlation_header_is_allowed(client):
    response = client.options(
        "/api/v1/stage1/voice/transcribe",
        headers={
            "Origin": "http://localhost:8082",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "authorization,content-type,x-voice-request-id",
        },
    )
    assert response.status_code == 200
    assert "x-voice-request-id" in response.headers["access-control-allow-headers"].lower()
