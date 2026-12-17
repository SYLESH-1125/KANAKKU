import httpx
import pytest

from app.core.config import Settings
from app.services import whatsapp_check


def settings(**change) -> Settings:
    values = {
        "enable_whatsapp": True,
        "whatsapp_token": "token",
        "whatsapp_phone_number_id": "1000",
        "whatsapp_app_secret": "secret",
        "whatsapp_verify_token": "verify",
        "whatsapp_number": "15551234567",
        **change,
    }
    return Settings(_env_file=None, **values)


def meta_says(monkeypatch: pytest.MonkeyPatch, status: int, body: dict) -> None:
    request = httpx.Request("GET", "https://graph.facebook.com")
    monkeypatch.setattr(
        whatsapp_check.httpx,
        "get",
        lambda *a, **k: httpx.Response(status, json=body, request=request),
    )


def test_names_what_is_missing_without_asking_meta():
    found = whatsapp_check.check(settings(whatsapp_token="", whatsapp_app_secret=""))
    assert found == [
        "Not set in backend/.env: KANAKKU_WHATSAPP_TOKEN",
        "Not set in backend/.env: KANAKKU_WHATSAPP_APP_SECRET",
    ]


def test_provider_credentials_do_not_activate_whatsapp_by_default():
    config = settings(enable_whatsapp=False)
    assert not config.whatsapp_ready
    assert whatsapp_check.check(config) == [
        "WhatsApp is disabled: set KANAKKU_ENABLE_WHATSAPP=true in backend/.env."
    ]


def test_missing_credentials_do_not_activate_whatsapp_even_when_enabled():
    config = settings(enable_whatsapp=True, whatsapp_token="")
    assert not config.whatsapp_ready


def test_whatsapp_graph_api_defaults_to_configured_v25_endpoint():
    assert Settings(_env_file=None).whatsapp_api == "https://graph.facebook.com/v25.0"


def test_accepts_settings_meta_knows(monkeypatch):
    meta_says(
        monkeypatch, 200, {"display_phone_number": "+1 555-123-4567", "verified_name": "Test"}
    )
    assert whatsapp_check.check(settings()) == []


def test_explains_an_expired_token_without_showing_it(monkeypatch):
    meta_says(monkeypatch, 401, {"error": {"code": 190, "message": "Session has expired"}})
    [problem] = whatsapp_check.check(settings(whatsapp_token="very-secret-token"))
    assert "expired" in problem
    assert "very-secret-token" not in problem


def test_notices_the_number_shown_in_the_app_is_not_meta_s(monkeypatch):
    meta_says(monkeypatch, 200, {"display_phone_number": "+1 555-000-0000"})
    [problem] = whatsapp_check.check(settings())
    assert "15550000000" in problem


def test_reads_the_names_meta_s_guides_use(monkeypatch):
    for name, value in {
        "KANAKKU_ENABLE_WHATSAPP": "true",
        "WHATSAPP_ACCESS_TOKEN": "t",
        "WHATSAPP_PHONE_NUMBER_ID": "123",
        "META_APP_SECRET": "s",
        "WHATSAPP_VERIFY_TOKEN": "v",
    }.items():
        monkeypatch.setenv(name, value)
    for name in ("TOKEN", "PHONE_NUMBER_ID", "APP_SECRET", "VERIFY_TOKEN"):
        monkeypatch.delenv(f"KANAKKU_WHATSAPP_{name}", raising=False)
    read = Settings(_env_file=None)
    assert (read.whatsapp_token, read.whatsapp_phone_number_id) == ("t", "123")
    assert read.whatsapp_ready


def test_gives_the_number_meta_has_when_it_is_not_set(monkeypatch):
    meta_says(monkeypatch, 200, {"display_phone_number": "+1 555-123-4567"})
    [problem] = whatsapp_check.check(settings(whatsapp_number=""))
    assert "15551234567" in problem
