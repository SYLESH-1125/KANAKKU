"""Synthetic end-to-end verification tests against the disposable PostgreSQL server."""
from app.core.config import Settings

ROOT = "/api/v1/verification/digilocker"


def begin(client, headers, identity="arun"):
    started = client.post(f"{ROOT}/initiate", headers=headers)
    assert started.status_code == 201, started.text
    session = started.json()
    sent = client.post(f"{ROOT}/mock/send-otp", headers=headers, json={"sessionId": session["sessionId"], "identityKey": identity})
    assert sent.status_code == 200, sent.text
    assert sent.json()["demoOtp"] == "123456"
    return session


def authenticated(client, headers, identity="arun"):
    session = begin(client, headers, identity)
    checked = client.post(f"{ROOT}/mock/verify-otp", headers=headers, json={"sessionId": session["sessionId"], "otp": "123456"})
    assert checked.status_code == 200, checked.text
    return session


def consent(client, headers, session, allow=True):
    return client.post(f"{ROOT}/mock/consent", headers=headers, json={"sessionId": session["sessionId"], "state": session["state"], "allow": allow})


def finish(client, headers, identity="arun"):
    session = authenticated(client, headers, identity)
    grant = consent(client, headers, session)
    assert grant.status_code == 200, grant.text
    result = client.get(f"{ROOT}/callback", headers=headers, params={"session_id": session["sessionId"], "state": session["state"], "code": grant.json()["code"]})
    return session, grant, result


def test_success_persistence_and_replay(client, log_in):
    headers = log_in()
    session, grant, result = finish(client, headers)
    assert result.status_code == 200, result.text
    assert result.json()["status"] == "VERIFIED_DEMO"
    assert result.json()["maskedUan"] == "XXXX XXXX 1234"
    assert "uan" not in result.json()
    assert client.get(f"{ROOT}/status", headers=headers).json()["referenceId"] == result.json()["referenceId"]
    replay = client.get(f"{ROOT}/callback", headers=headers, params={"session_id": session["sessionId"], "state": session["state"], "code": grant.json()["code"]})
    assert replay.status_code == 409


def test_invalid_otp_attempts_and_expiry(client, log_in, db):
    headers = log_in()
    session = begin(client, headers)
    for number in range(5):
        wrong = client.post(f"{ROOT}/mock/verify-otp", headers=headers, json={"sessionId": session["sessionId"], "otp": "000000"})
        assert wrong.status_code == 422, (number, wrong.text)
    assert client.post(f"{ROOT}/mock/verify-otp", headers=headers, json={"sessionId": session["sessionId"], "otp": "123456"}).status_code == 429
    other = begin(client, headers, "lakshmi")
    db.execute("update digilocker_mock_sessions set otp_expires_at=now()-interval '1 second' where id=%s", (other["sessionId"],))
    assert client.post(f"{ROOT}/mock/verify-otp", headers=headers, json={"sessionId": other["sessionId"], "otp": "123456"}).status_code == 410


def test_consent_state_and_denial(client, log_in):
    headers = log_in()
    session = authenticated(client, headers)
    bad = client.post(f"{ROOT}/mock/consent", headers=headers, json={"sessionId": session["sessionId"], "state": "invalid-state-xxxxxxxxxxxx", "allow": True})
    assert bad.status_code == 400
    denied = consent(client, headers, session, False)
    assert denied.json()["status"] == "DENIED"
    assert consent(client, headers, session).status_code == 409


def test_document_failures(client, log_in):
    headers = log_in()
    expected = {"rajesh": "DOCUMENT_NOT_FOUND", "priya": "DOCUMENT_INACTIVE", "suresh": "IDENTITY_MISMATCH", "karthik": "PROVIDER_UNAVAILABLE", "timeout": "PROVIDER_TIMEOUT"}
    for identity, reason in expected.items():
        _, _, result = finish(client, headers, identity)
        assert result.status_code == 200, result.text
        assert result.json()["failureReason"] == reason
        assert result.json()["status"] == "FAILED"


def test_duplicate_uan_and_same_worker_retry(client, log_in):
    first = log_in()
    assert finish(client, first)[2].json()["status"] == "VERIFIED_DEMO"
    assert finish(client, first)[2].json()["status"] == "VERIFIED_DEMO"
    second = log_in("+919876543211")
    result = finish(client, second)[2]
    assert result.json()["failureReason"] == "UAN_ALREADY_LINKED"


def test_expired_session_code_state_and_ownership(client, log_in, db):
    first = log_in()
    session = authenticated(client, first)
    grant = consent(client, first, session).json()
    second = log_in("+919876543211")
    params = {"session_id": session["sessionId"], "state": session["state"], "code": grant["code"]}
    assert client.get(f"{ROOT}/callback", headers=second, params=params).status_code == 404
    assert client.get(f"{ROOT}/callback", params=params).status_code == 401
    assert client.get(f"{ROOT}/callback", headers=first, params={**params, "state": "invalid-state-xxxxxxxxxxxx"}).status_code == 400
    db.execute("update digilocker_mock_sessions set code_expires_at=now()-interval '1 second' where id=%s", (session["sessionId"],))
    assert client.get(f"{ROOT}/callback", headers=first, params=params).status_code == 410
    expired = begin(client, first)
    db.execute("update digilocker_mock_sessions set expires_at=now()-interval '1 second' where id=%s", (expired["sessionId"],))
    assert client.post(f"{ROOT}/mock/verify-otp", headers=first, json={"sessionId": expired["sessionId"], "otp": "123456"}).status_code == 410


def test_cancel_and_production_guard(client, log_in):
    headers = log_in()
    session = begin(client, headers)
    assert client.post(f"{ROOT}/cancel", headers=headers, json={"sessionId": session["sessionId"]}).json()["status"] == "CANCELLED"
    assert client.post(f"{ROOT}/mock/verify-otp", headers=headers, json={"sessionId": session["sessionId"], "otp": "123456"}).status_code == 409
    assert not Settings(database_url="postgresql://example", digilocker_mock_enabled=True, digilocker_mode="mock", secret="test").digilocker_demo_ready
    assert not Settings(database_url="", demo_mode=True, digilocker_mock_enabled=False, digilocker_mode="mock", secret="test").digilocker_demo_ready


def test_frontend_cannot_set_verification_status(client, log_in):
    headers = log_in()
    assert client.post(f"{ROOT}/status", headers=headers, json={"status": "VERIFIED_DEMO"}).status_code == 405
    assert client.get(f"{ROOT}/status", headers=headers).json()["status"] == "NOT_VERIFIED"
