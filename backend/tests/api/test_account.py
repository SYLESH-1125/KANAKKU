import pytest
from psycopg.types.json import Jsonb

from app.core.config import get_settings
from tests.conftest import AGREED

PHONE = "+919876543210"
CODE, VERIFY, ACCOUNT = "/api/v1/auth/code", "/api/v1/auth/verify", "/api/v1/account"


def ask(client, phone=PHONE):
    return client.post(CODE, json={"phone": phone})


def verify(client, sent, code=None, **change):
    body = {"challengeId": sent["challengeId"], "code": code or sent["testCode"], **AGREED}
    return client.post(VERIFY, json=body | change)


def wrong(sent):
    return f"{(int(sent['testCode']) + 1) % 1_000_000:06}"


def error(reply):
    return reply.status_code, reply.json()["error"]["code"]


def test_signing_in_makes_an_account_once(client, db):
    first = verify(client, ask(client).json())
    assert first.json()["isNew"] is True
    headers = {"Authorization": f"Bearer {first.json()['token']}"}
    assert client.get(ACCOUNT, headers=headers).json()["phone"] == PHONE

    db.execute("update login_codes set created_at = created_at - interval '1 minute'")
    second = verify(client, ask(client).json())
    assert second.json()["isNew"] is False
    assert second.json()["workerId"] == first.json()["workerId"]


def test_authenticated_profile_restores_server_identity_without_other_workers(client, db):
    first = verify(client, ask(client).json()).json()
    db.execute(
        "update workers set profile=%s, profile_updated_at=now() where id=%s",
        (Jsonb({"name": "Meena", "state": "Tamil Nadu", "occupations": ["TAILOR", "TUTOR"]}), first["workerId"]),
    )
    headers = {"Authorization": f"Bearer {first['token']}"}
    profile = client.get("/api/v1/account/profile", headers=headers)
    assert profile.status_code == 200
    assert profile.headers["cache-control"] == "private, no-store"
    assert profile.json()["profile"]["name"] == "Meena"
    assert profile.json()["profile"]["occupations"] == ["TAILOR", "TUTOR"]
    assert profile.json()["workerId"] == first["workerId"]
    assert client.get("/api/v1/account/profile").status_code == 401

    second = verify(client, ask(client, "+919876543211").json()).json()
    second_profile = client.get(
        "/api/v1/account/profile", headers={"Authorization": f"Bearer {second['token']}"}
    ).json()
    assert second_profile["workerId"] == second["workerId"]
    assert second_profile["profile"]["name"] == ""
    assert client.get("/api/v1/account/profile", headers=headers).json()["profile"]["name"] == "Meena"


def test_web_login_preflight_has_scoped_cors(client):
    headers = {"Origin": "http://localhost:8082", "Access-Control-Request-Method": "POST",
               "Access-Control-Request-Headers": "content-type"}
    response = client.options("/api/v1/auth/code", headers=headers)
    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == "http://localhost:8082"
    assert "content-type" in response.headers["access-control-allow-headers"].lower()
    assert client.post("/api/v1/auth/code", json={"phone": PHONE}, headers={"Origin": "http://localhost:8082"}).status_code == 200


def test_consent_is_recorded_with_its_version(client, db):
    verify(client, ask(client).json())
    assert db.execute("select purpose, notice_version from consents").fetchall() == [
        ("KEEP_RECORDS", "2026-12-14")
    ]


@pytest.mark.parametrize("change", [{"agreedToNotice": None}, {"isAdult": False}])
def test_no_account_without_consent_or_for_a_child(client, db, change):
    assert error(verify(client, ask(client).json(), **change)) == (422, "INVALID")
    assert db.execute("select count(*) from workers").fetchone() == (0,)


def test_a_code_works_once(client):
    sent = ask(client).json()
    assert verify(client, sent).status_code == 200
    assert error(verify(client, sent)) == (400, "CODE_EXPIRED")


def test_five_wrong_guesses_end_the_code_even_for_the_right_one(client):
    sent = ask(client).json()
    for _ in range(5):
        assert error(verify(client, sent, wrong(sent))) == (400, "WRONG_CODE")
    assert error(verify(client, sent)) == (400, "CODE_EXPIRED")


def test_an_old_code_does_not_work(client, db):
    sent = ask(client).json()
    db.execute("update login_codes set expires_at = now() - interval '1 second'")
    assert error(verify(client, sent)) == (400, "CODE_EXPIRED")


def test_codes_are_limited(client, db):
    ask(client)
    assert error(ask(client)) == (429, "CODE_TOO_SOON")
    for _ in range(4):
        db.execute("update login_codes set created_at = created_at - interval '1 minute'")
        assert ask(client).status_code == 200
    db.execute("update login_codes set created_at = created_at - interval '1 minute'")
    assert error(ask(client)) == (429, "TOO_MANY_CODES")


@pytest.mark.parametrize("phone", ["9876543210", "+915876543210", "+91987654321", "", "+1 555"])
def test_only_indian_mobile_numbers(client, phone):
    assert ask(client, phone).status_code == 422


def test_an_error_never_repeats_what_was_sent(client):
    assert "555" not in ask(client, "+1 555").text


def test_neither_the_code_nor_the_token_is_stored(client, db):
    sent = ask(client).json()
    token = verify(client, sent).json()["token"]
    stored = db.execute("select code_hash from login_codes").fetchall()
    stored += db.execute("select token_hash from sessions").fetchall()
    for (value,) in stored:
        assert sent["testCode"].encode() not in value
        assert token.encode() not in value


def test_the_code_is_never_shown_once_a_real_database_is_used(client, monkeypatch):
    monkeypatch.setattr(get_settings(), "database_url", "postgresql://real")
    reply = ask(client)
    assert error(reply) == (503, "NO_SMS")
    assert "testCode" not in reply.text


@pytest.mark.parametrize("headers", [{}, {"Authorization": "Bearer nope"}])
def test_private_pages_need_a_session(client, headers):
    assert error(client.get(ACCOUNT, headers=headers)) == (401, "SIGN_IN")


def test_logging_out_ends_the_session(client, log_in):
    headers = log_in()
    assert client.post("/api/v1/auth/logout", headers=headers).status_code == 204
    assert client.get(ACCOUNT, headers=headers).status_code == 401


def test_an_expired_session_does_not_work(client, db, log_in):
    headers = log_in()
    db.execute("update sessions set expires_at = now()")
    assert client.get(ACCOUNT, headers=headers).status_code == 401


class FakeMeta:
    def __init__(self, works=True):
        self.sent: list[dict] = []
        self.works = works

    def send(self, payload):
        self.sent.append(payload)
        return self.works


@pytest.fixture
def real_database_with_whatsapp_codes(client, monkeypatch):
    monkeypatch.setattr(get_settings(), "database_url", "postgresql://real")
    monkeypatch.setattr(get_settings(), "whatsapp_login_template", "kanakku_login")
    real = client.app.state.whatsapp
    client.app.state.whatsapp = fake = FakeMeta()
    yield fake
    client.app.state.whatsapp = real


def test_with_a_real_database_the_code_goes_out_on_whatsapp(
    client, real_database_with_whatsapp_codes
):
    meta = real_database_with_whatsapp_codes
    reply = ask(client)

    assert reply.status_code == 200
    assert reply.json()["testCode"] is None
    message = meta.sent[-1]
    assert message["to"] == "919876543210"
    assert message["type"] == "template"
    template = message["template"]
    assert template["name"] == "kanakku_login"
    code = template["components"][0]["parameters"][0]["text"]
    assert template["components"][1]["parameters"][0]["text"] == code
    sent = reply.json() | {"testCode": code}
    assert verify(client, sent).status_code == 200


def test_when_meta_refuses_the_worker_is_told_the_code_was_not_sent(
    client, real_database_with_whatsapp_codes
):
    real_database_with_whatsapp_codes.works = False
    reply = ask(client)

    assert error(reply) == (503, "CODE_NOT_SENT")
    assert "testCode" not in reply.text


class FakeSupabase:
    """Stands in for Supabase Auth: a test number whose code is always 123456."""

    def __init__(self, sends=True):
        self.sent: list[str] = []
        self.sends = sends

    def send(self, phone):
        self.sent.append(phone)
        return self.sends

    def check(self, phone, code):
        return phone in self.sent and code == "123456"


@pytest.fixture
def supabase_codes(client, monkeypatch):
    monkeypatch.setattr(get_settings(), "database_url", "postgresql://real")
    monkeypatch.setattr(get_settings(), "supabase_url", "https://example.supabase.co")
    monkeypatch.setattr(get_settings(), "supabase_key", "public-key")
    real = client.app.state.supabase
    client.app.state.supabase = fake = FakeSupabase()
    yield fake
    client.app.state.supabase = real


def test_supabase_sends_the_code_and_checks_it(client, supabase_codes):
    reply = ask(client)

    assert reply.status_code == 200
    assert reply.json()["testCode"] is None
    assert supabase_codes.sent == [PHONE]
    assert error(verify(client, reply.json(), code="654321")) == (400, "WRONG_CODE")
    assert verify(client, reply.json(), code="123456").status_code == 200


def test_a_supabase_code_still_has_the_attempt_limit(client, supabase_codes):
    sent = ask(client).json()
    for _ in range(5):
        verify(client, sent, code="654321")

    assert error(verify(client, sent, code="123456")) == (400, "CODE_EXPIRED")


def test_when_supabase_cannot_send_the_worker_is_told(client, supabase_codes):
    supabase_codes.sends = False

    assert error(ask(client)) == (503, "CODE_NOT_SENT")
