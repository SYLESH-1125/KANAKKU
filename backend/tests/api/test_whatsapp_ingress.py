import hashlib
import hmac

import httpx
from fastapi import FastAPI, Request
from fastapi.responses import PlainTextResponse, Response
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.whatsapp_ingress import BACKEND_URL, WEBHOOK_PATH, create_app


def config(**overrides) -> Settings:
    return Settings(
        _env_file=None,
        enable_whatsapp=True,
        whatsapp_token="test-token",
        whatsapp_phone_number_id="1000",
        whatsapp_app_secret="test-app-secret",
        whatsapp_verify_token="test-verify",
        whatsapp_number="15551234567",
        **overrides,
    )


def signature(body: bytes, secret: str = "test-app-secret") -> str:
    digest = hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()
    return f"sha256={digest}"


def fake_backend() -> tuple[FastAPI, list[tuple[str, str, bytes]]]:
    backend = FastAPI()
    received: list[tuple[str, str, bytes]] = []

    @backend.api_route(WEBHOOK_PATH, methods=["GET", "POST"])
    async def webhook(request: Request):
        body = await request.body()
        received.append((request.method, request.url.query, body))
        if request.method == "GET":
            return PlainTextResponse(request.query_params.get("hub.challenge", ""))
        return Response(status_code=200)

    return backend, received


def test_ingress_forwards_valid_meta_challenge_and_signature_only_to_fixed_api_route():
    backend, received = fake_backend()
    ingress = create_app(config(), transport=None)
    ingress.state.transport = httpx.ASGITransport(app=backend)
    client = TestClient(ingress)

    verify = client.get(
        WEBHOOK_PATH,
        params={
            "hub.mode": "subscribe",
            "hub.verify_token": "test-verify",
            "hub.challenge": "challenge-123",
        },
    )
    assert verify.status_code == 200 and verify.text == "challenge-123"

    body = b'{"object":"whatsapp_business_account"}'
    event = client.post(
        WEBHOOK_PATH, content=body, headers={"x-hub-signature-256": signature(body)}
    )
    assert event.status_code == 200
    assert [one[0] for one in received] == ["GET", "POST"]
    assert received[1][2] == body
    assert BACKEND_URL.endswith(WEBHOOK_PATH)


def test_ingress_rejects_bad_challenge_without_forwarding():
    backend, received = fake_backend()
    client = TestClient(create_app(config(), transport=httpx.ASGITransport(app=backend)))
    response = client.get(
        WEBHOOK_PATH,
        params={"hub.mode": "subscribe", "hub.verify_token": "wrong", "hub.challenge": "x"},
    )
    assert response.status_code == 403
    assert received == []


def test_ingress_rejects_bad_signature_and_unrelated_paths():
    backend, received = fake_backend()
    client = TestClient(create_app(config(), transport=httpx.ASGITransport(app=backend)))
    bad = client.post(WEBHOOK_PATH, content=b"{}", headers={"x-hub-signature-256": "sha256=bad"})
    other = client.get("/api/v1/health")
    assert bad.status_code == 401
    assert other.status_code == 404
    assert received == []


def test_ingress_rejects_oversized_request_before_forwarding():
    backend, received = fake_backend()
    client = TestClient(create_app(config(), transport=httpx.ASGITransport(app=backend)))
    response = client.post(
        WEBHOOK_PATH,
        content=b"x",
        headers={"content-length": "1000001", "x-hub-signature-256": signature(b"x")},
    )
    assert response.status_code == 413
    assert received == []
