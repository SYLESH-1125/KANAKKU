import hashlib
import hmac
import json
from datetime import date
from uuid import uuid4

import pytest

from app.api.whatsapp import process_inbound
from app.schemas.receipt import ReceiptReading
from app.services import whatsapp
from app.services.whatsapp_client import MediaProblem, MetaDeliveryError

WORKER = "+919876543210"
WA_ID = "919876543210"
PHOTO = b"\x89PNG receipt photo"


class FakeMeta:
    """Stands in for Meta: keeps what would be sent, and serves photos."""

    def __init__(self):
        self.sent: list[dict] = []
        self.photos: dict[str, bytes] = {}

    def send(self, payload):
        self.sent.append(payload)

    def media(self, media_id):
        if media_id not in self.photos:
            raise MediaProblem("missing")
        return self.photos[media_id]

    def last(self) -> dict:
        return self.sent[-1]

    def last_text(self) -> str:
        message = self.last()
        if message["type"] == "text":
            return message["text"]["body"]
        return message["interactive"]["body"]["text"]

    def choices(self) -> dict[str, str]:
        """Button or list titles, mapped to the id WhatsApp sends back when one is pressed."""
        action = self.last()["interactive"]["action"]
        if "buttons" in action:
            return {one["reply"]["title"]: one["reply"]["id"] for one in action["buttons"]}
        return {row["title"]: row["id"] for row in action["sections"][0]["rows"]}


@pytest.fixture
def meta(client):
    # Starlette's State does not undo well with monkeypatch, so it is put back by hand.
    real = client.app.state.whatsapp
    client.app.state.whatsapp = fake = FakeMeta()
    yield fake
    client.app.state.whatsapp = real


counter = iter(range(10**9))


def deliver(client, message: dict, secret="test-app-secret", **extra):
    message = {"from": WA_ID, "id": f"wamid.{next(counter)}", "timestamp": "1765800000", **message}
    body = json.dumps(
        {
            "object": "whatsapp_business_account",
            "entry": [{"changes": [{"field": "messages", "value": {"messages": [message]}}]}],
        }
    ).encode()
    signature = "sha256=" + hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()
    return client.post(
        "/api/v1/whatsapp/webhook",
        content=body,
        headers={"x-hub-signature-256": signature, "content-type": "application/json"},
        **extra,
    )


def text(client, body: str):
    return deliver(client, {"type": "text", "text": {"body": body}})


def press(client, meta, title: str):
    choice = meta.choices()[title]
    kind = "button_reply" if "buttons" in meta.last()["interactive"]["action"] else "list_reply"
    return deliver(
        client,
        {"type": "interactive", "interactive": {"type": kind, kind: {"id": choice}}},
    )


@pytest.fixture
def linked(client, log_in, meta):
    headers = log_in(WORKER)
    stream = client.post(
        "/api/v1/stage1/income-streams",
        json={"occupation_code": "TAILOR", "label": "Tailoring"},
        headers=headers,
    )
    assert stream.status_code == 201
    code = client.post("/api/v1/whatsapp/link", json={"language": "en"}, headers=headers).json()
    text(client, f"LINK {code['code']}")
    assert "now linked" in meta.last_text()
    return headers


def synced(client, headers) -> list[dict]:
    reply = client.post(
        "/api/v1/sync", json={"cursor": 0, "records": [], "profile": None}, headers=headers
    )
    return reply.json()["records"]


def test_meta_checks_the_webhook_with_the_verify_token(client):
    asked = {"hub.mode": "subscribe", "hub.challenge": "1158201444"}
    good = client.get(
        "/api/v1/whatsapp/webhook", params={**asked, "hub.verify_token": "test-verify"}
    )
    assert good.status_code == 200 and good.text == "1158201444"
    bad = client.get("/api/v1/whatsapp/webhook", params={**asked, "hub.verify_token": "guess"})
    assert bad.status_code == 403


def test_a_delivery_not_signed_by_meta_is_refused(client, meta):
    reply = deliver(client, {"type": "text", "text": {"body": "hi"}}, secret="someone-else")
    assert reply.status_code == 401
    assert meta.sent == []


def test_an_unlinked_number_is_told_how_to_link(client, meta):
    text(client, "500 blouse")
    assert "not linked" in meta.last_text()


def test_failed_acknowledged_message_is_retryable_after_restart(client, meta, db, monkeypatch):
    original = whatsapp.handle
    def broken(*args, **kwargs):
        raise RuntimeError("synthetic worker interruption")
    monkeypatch.setattr(whatsapp, "handle", broken)
    assert text(client, "hi").status_code == 200
    row = db.execute("select id,processing_status,payload from whatsapp_messages").fetchone()
    assert row[1] == "FAILED" and row[2] is not None
    monkeypatch.setattr(whatsapp, "handle", original)
    db.execute("update whatsapp_messages set next_attempt_at=now() where id=%s", (row[0],))
    assert process_inbound(client.app, row[0]) is True
    assert db.execute("select processing_status,payload from whatsapp_messages where id=%s", (row[0],)).fetchone() == ("DONE", None)
    assert "not linked" in meta.last_text()


def test_the_code_works_only_from_the_accounts_own_number(client, log_in, meta, db):
    headers = log_in(WORKER)
    code = client.post("/api/v1/whatsapp/link", json={"language": "ta"}, headers=headers).json()
    assert code["number"] == "919000000000" and len(code["code"]) == 6

    deliver(
        client, {"from": "919811111111", "type": "text", "text": {"body": f"LINK {code['code']}"}}
    )
    assert "did not work" in meta.last_text()
    text(client, "LINK 000000" if code["code"] != "000000" else "LINK 111111")
    assert "did not work" in meta.last_text()
    assert client.get("/api/v1/whatsapp/link", headers=headers).json()["linked"] is False

    text(client, f"LINK {code['code']}")
    assert "இணைக்கப்பட்டது" in meta.last_text()  # In the language the app was in.
    assert client.get("/api/v1/whatsapp/link", headers=headers).json()["linked"] is True
    (purpose,) = db.execute("select purpose from consents where purpose = 'WHATSAPP'").fetchone()
    assert purpose == "WHATSAPP"


def test_alternate_number_requires_signed_message_from_selected_sender(client, log_in, meta, db):
    headers = log_in(WORKER)
    selected = "+919811111111"
    response = client.post("/api/v1/whatsapp/link", json={
        "language": "en", "intendedNumber": selected,
    }, headers=headers)
    assert response.status_code == 200
    code = response.json()
    assert code["intendedNumberMasked"].endswith("1111")
    assert selected not in response.text
    pending = client.get("/api/v1/whatsapp/link", headers=headers).json()
    assert pending["pendingNumberMasked"].endswith("1111")
    assert pending["linked"] is False
    text(client, f"LINK {code['code']}")
    assert "did not work" in meta.last_text()
    assert client.get("/api/v1/whatsapp/link", headers=headers).json()["linked"] is False
    deliver(client, {"from": selected[1:], "type": "text", "text": {"body": f"LINK {code['code']}"}})
    assert "now linked" in meta.last_text()
    assert client.get("/api/v1/whatsapp/link", headers=headers).json()["linked"] is True
    assert db.execute("select wa_id from whatsapp_links").fetchone()[0] == selected[1:]
    assert db.execute("select phone from workers").fetchone()[0] == WORKER


def test_replayed_link_code_and_already_linked_number_are_rejected(client, log_in, meta, db):
    headers = log_in(WORKER)
    code = client.post("/api/v1/whatsapp/link", json={"language": "en"}, headers=headers).json()
    text(client, f"LINK {code['code']}")
    text(client, f"LINK {code['code']}")
    assert "did not work" in meta.last_text()
    other_headers = log_in("+919876543211")
    response = client.post("/api/v1/whatsapp/link", json={
        "language": "en", "intendedNumber": WORKER,
    }, headers=other_headers)
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "NUMBER_UNAVAILABLE"
    assert db.execute("select count(*) from whatsapp_links").fetchone()[0] == 1


def test_expired_or_cancelled_alternate_link_does_not_change_existing_link(client, log_in, meta, db):
    headers = log_in(WORKER)
    code = client.post("/api/v1/whatsapp/link", json={"language": "en"}, headers=headers).json()
    text(client, f"LINK {code['code']}")
    replacement = client.post("/api/v1/whatsapp/link", json={
        "language": "en", "intendedNumber": "+919811111111", "replaceExisting": True,
    }, headers=headers)
    assert replacement.status_code == 200
    db.execute("update whatsapp_link_codes set expires_at=now()-interval '1 second'")
    deliver(client, {"from": "919811111111", "type": "text",
                     "text": {"body": f"LINK {replacement.json()['code']}"}})
    assert "did not work" in meta.last_text()
    assert db.execute("select wa_id from whatsapp_links").fetchone()[0] == WA_ID
    db.execute("update whatsapp_link_codes set expires_at=now()+interval '1 minute'")
    assert client.delete("/api/v1/whatsapp/link/pending", headers=headers).status_code == 204
    assert db.execute("select count(*) from whatsapp_link_codes").fetchone()[0] == 0


def test_meta_rejection_keeps_inbound_link_message_retryable(client, log_in, meta, db):
    headers = log_in(WORKER)
    code = client.post("/api/v1/whatsapp/link", json={"language": "en"}, headers=headers).json()
    meta.send = lambda _: False
    assert text(client, f"LINK {code['code']}").status_code == 200
    assert db.execute("select processing_status from whatsapp_messages").fetchone()[0] == "FAILED"
    assert db.execute("select count(*) from whatsapp_links").fetchone()[0] == 0


def test_meta_error_code_is_saved_without_message_or_token(client, meta, db):
    def rejected(_):
        raise MetaDeliveryError("META_131030")
    meta.send_strict = rejected
    assert text(client, "Hi").status_code == 200
    row = db.execute(
        "select processing_status,last_error_code,payload from whatsapp_messages"
    ).fetchone()
    assert row[0:2] == ("FAILED", "META_131030")
    assert row[2] is not None


def test_two_workers_cannot_hold_pending_codes_for_one_sender(client, log_in):
    first = log_in(WORKER)
    second = log_in("+919876543211")
    chosen = "+919811111111"
    assert client.post("/api/v1/whatsapp/link", json={
        "language": "en", "intendedNumber": chosen,
    }, headers=first).status_code == 200
    other = client.post("/api/v1/whatsapp/link", json={
        "language": "en", "intendedNumber": chosen,
    }, headers=second)
    assert other.status_code == 409
    assert other.json()["error"]["code"] == "NUMBER_UNAVAILABLE"


def test_link_request_is_rate_limited_without_erasing_first_challenge(client, log_in, db):
    headers = log_in(WORKER)
    first = client.post("/api/v1/whatsapp/link", json={"language": "en"}, headers=headers)
    assert first.status_code == 200
    second = client.post("/api/v1/whatsapp/link", json={"language": "en"}, headers=headers)
    assert second.status_code == 429
    assert db.execute("select count(*) from whatsapp_link_codes").fetchone()[0] == 1


def test_synthetic_link_requires_development_mode_and_explicit_shared_consent(client, log_in, db, monkeypatch):
    from app.core.config import get_settings

    headers = log_in(WORKER)
    settings = get_settings()
    _ = settings.secret_key
    monkeypatch.setattr(settings, "database_url", "postgresql://production.invalid/kanakku")
    db.execute("update workers set demo_synthetic=true where phone=%s", (WORKER,))
    initial = client.get("/api/v1/whatsapp/link", headers=headers).json()
    assert initial["demoSynthetic"] is True
    assert initial["demoLinkAllowed"] is False
    response = client.post("/api/v1/whatsapp/link", json={
        "language": "en", "intendedNumber": "+919811111111", "allowSharedDemo": True,
    }, headers=headers)
    assert response.status_code == 403
    assert response.json()["error"]["code"] == "DEMO_LINK_RESTRICTED"
    monkeypatch.setattr(settings, "database_url", "")
    assert client.get("/api/v1/whatsapp/link", headers=headers).json()["demoLinkAllowed"] is True
    response = client.post("/api/v1/whatsapp/link", json={
        "language": "en", "intendedNumber": "+919811111111",
    }, headers=headers)
    assert response.status_code == 403


def test_each_shared_demo_worker_can_link_same_owned_number_sequentially(client, log_in, db, meta, monkeypatch):
    from app.core.config import get_settings

    assert get_settings().is_development
    selected = "+919811111111"
    for phone in ("+919000000001", "+919000000002", "+919000000003"):
        headers = log_in(phone)
        db.execute("update workers set demo_synthetic=true where phone=%s", (phone,))
        challenge = client.post("/api/v1/whatsapp/link", json={
            "language": "en", "intendedNumber": selected, "allowSharedDemo": True,
        }, headers=headers)
        assert challenge.status_code == 200
        code = challenge.json()["code"]
        # The same code sent by the wrong sender proves nothing.
        text(client, f"LINK {code}")
        assert client.get("/api/v1/whatsapp/link", headers=headers).json()["linked"] is False
        deliver(client, {"from": selected[1:], "type": "text", "text": {"body": f"LINK {code}"}})
        assert client.get("/api/v1/whatsapp/link", headers=headers).json()["linked"] is True
        assert db.execute("select count(*) from whatsapp_links where wa_id=%s", (selected[1:],)).fetchone()[0] == 1
        assert client.delete("/api/v1/whatsapp/link", headers=headers).status_code == 204


def test_shared_demo_alternate_sender_confirms_into_only_its_worker_history(client, log_in, db, meta):
    from app.core.config import get_settings

    assert get_settings().is_development
    meena = log_in("+919000000001")
    arun = log_in("+919000000002")
    stream = client.post("/api/v1/stage1/income-streams", json={
        "occupation_code": "TAILOR", "label": "Tailoring",
    }, headers=meena)
    assert stream.status_code == 201
    db.execute("update workers set demo_synthetic=true where phone in (%s,%s)",
               ("+919000000001", "+919000000002"))
    sender = "919811111111"
    code = client.post("/api/v1/whatsapp/link", json={
        "language": "en", "intendedNumber": "+" + sender, "allowSharedDemo": True,
    }, headers=meena).json()["code"]

    def send(body):
        return deliver(client, {"from": sender, "type": "text", "text": {"body": body}})

    send(f"LINK {code}")
    send("500 blouse stitching from Lakshmi cash")
    assert client.get("/api/v1/stage1/history", headers=meena).json() == []
    choice = meta.choices()["Earned from work"]
    deliver(client, {"from": sender, "type": "interactive", "interactive": {
        "type": "button_reply", "button_reply": {"id": choice},
    }})
    choice = meta.choices()["Save"]
    deliver(client, {"from": sender, "type": "interactive", "interactive": {
        "type": "button_reply", "button_reply": {"id": choice},
    }})
    history = client.get("/api/v1/stage1/history", headers=meena).json()
    assert len(history) == 1
    assert history[0]["source"] == "WHATSAPP"
    assert history[0]["received_paise"] == 50_000
    assert client.get("/api/v1/stage1/history", headers=arun).json() == []


def test_too_many_wrong_codes_end_the_code(client, log_in, meta):
    headers = log_in(WORKER)
    code = client.post("/api/v1/whatsapp/link", json={"language": "en"}, headers=headers).json()
    wrong = "000000" if code["code"] != "000000" else "111111"
    for _ in range(whatsapp.CODE_TRIES):
        text(client, f"LINK {wrong}")
    text(client, f"LINK {code['code']}")
    assert "did not work" in meta.last_text()


def test_a_message_becomes_a_record_only_after_save(client, linked, meta):
    text(client, "500 blouse stitching from Lakshmi cash")
    assert meta.last()["type"] == "interactive"
    assert meta.last_text().startswith("What kind of money")
    press(client, meta, "Earned from work")

    summary = meta.last_text()
    assert "Amount: ₹500" in summary and "Person: Lakshmi" in summary
    assert "not proof that money was paid" in summary
    assert synced(client, linked) == []

    press(client, meta, "Save")
    assert meta.last_text().startswith("Saved as KNK-")
    [record] = synced(client, linked)
    assert record["transaction"]["source"] == "WHATSAPP"
    assert record["transaction"]["direction"] == "IN"
    assert (
        record["versions"][0] | {"amountPaise": 50_000, "category": "WORK_INCOME"}
        == record["versions"][0]
    )
    assert record["versions"][0]["paymentMethod"] == "CASH"
    assert record["receipt"] is None
    history = client.get("/api/v1/stage1/history", headers=linked)
    assert history.status_code == 200
    assert [(item["kind"], item["received_paise"], item["source"]) for item in history.json()] == [
        ("WORK", 50_000, "WHATSAPP"),
    ]
    with client.app.state.pool.connection() as connection:
        work = connection.execute(
            "select id, income_stream_id, capture_status from work_events"
        ).fetchone()
        assert work is not None and work[2] == "CONFIRMED"
        payment = connection.execute(
            "select amount_paise, payment_method, financial_class, reported_status, source_observation_id from payment_claims"
        ).fetchone()
        assert payment[:4] == (50_000, "CASH", "WORK_INCOME", "REPORTED_RECEIVED")
        source = connection.execute(
            "select source_type, source_record_reference from source_observations where id = %s",
            (payment[4],),
        ).fetchone()
        assert source[0] == "WHATSAPP"
        assert connection.execute(
            "select count(*) from stage2_outbox_events where event_type = 'financial.claim.committed'"
        ).fetchone()[0] == 1
        from app.services import stage2

        assert stage2.process_one(connection, client.app.state.settings.files_dir)
        assert connection.execute(
            "select status from stage2_outbox_events where event_type = 'financial.claim.committed'"
        ).fetchone()[0] == "DELIVERED"
        (work_id,) = connection.execute("select id from work_events").fetchone()
    snapshot = client.get(f"/api/v1/stage2/work-events/{work_id}/snapshot", headers=linked)
    assert snapshot.status_code == 200
    assert snapshot.json()["reported_received_paise"] == 50_000


def test_open_whatsapp_draft_is_worker_scoped_and_app_confirm_uses_stage1(client, log_in, meta):
    worker = log_in(WORKER)
    other = log_in("+919876543211")
    code = client.post("/api/v1/whatsapp/link", json={"language": "en"}, headers=worker).json()
    text(client, f"LINK {code['code']}")
    text(client, "500 blouse stitching from Lakshmi cash")
    press(client, meta, "Earned from work")

    drafts = client.get("/api/v1/whatsapp/drafts", headers=worker)
    assert drafts.status_code == 200
    assert len(drafts.json()) == 1
    draft = drafts.json()[0]
    assert draft["suggestedOccupationCode"] == "TAILOR"
    assert draft["status"] == "OPEN" and draft["source"] == "WHATSAPP"
    assert client.get("/api/v1/whatsapp/drafts", headers=other).json() == []
    assert client.get(f"/api/v1/whatsapp/drafts/{draft['id']}", headers=other).status_code == 404
    assert client.put(f"/api/v1/whatsapp/drafts/{draft['id']}", headers=other,
                      json={"amountPaise": 99900}).status_code == 404
    assert client.delete(f"/api/v1/whatsapp/drafts/{draft['id']}", headers=other).status_code == 404
    corrected = client.put(f"/api/v1/whatsapp/drafts/{draft['id']}", headers=worker,
                           json={"description": "Blouse stitching"})
    assert corrected.status_code == 200
    assert client.post(f"/api/v1/whatsapp/drafts/{draft['id']}/confirm", headers=worker,
                       json={"workValuePaise": 50000}).status_code == 422
    assert client.get("/api/v1/stage1/history", headers=worker).json() == []

    stream = client.post("/api/v1/stage1/income-streams", headers=worker,
                         json={"occupationCode": "TAILOR", "label": "Tailoring"})
    assert stream.status_code == 201
    saved = client.post(f"/api/v1/whatsapp/drafts/{draft['id']}/confirm", headers=worker,
                        json={"incomeStreamId": stream.json()["id"], "workValuePaise": 50000})
    assert saved.status_code == 200, saved.text
    assert saved.json()["status"] == "SAVED"
    repeated = client.post(f"/api/v1/whatsapp/drafts/{draft['id']}/confirm", headers=worker,
                           json={"incomeStreamId": stream.json()["id"], "workValuePaise": 50000})
    assert repeated.status_code == 200
    assert client.get(f"/api/v1/whatsapp/drafts/{draft['id']}", headers=worker).json()["status"] == "SAVED"
    assert client.get("/api/v1/whatsapp/drafts", headers=worker).json() == []
    history = client.get("/api/v1/stage1/history", headers=worker).json()
    assert len(history) == 1
    assert (history[0]["work_value_paise"], history[0]["received_paise"], history[0]["source"]) == (
        50000, 50000, "WHATSAPP")
    assert client.get("/api/v1/stage1/history", headers=other).json() == []


def test_worker_can_discard_only_own_open_whatsapp_draft(client, linked, meta):
    text(client, "500 blouse stitching from Lakshmi cash")
    [draft] = client.get("/api/v1/whatsapp/drafts", headers=linked).json()
    assert client.delete(f"/api/v1/whatsapp/drafts/{draft['id']}", headers=linked).status_code == 204
    assert client.get("/api/v1/whatsapp/drafts", headers=linked).json() == []
    assert client.get("/api/v1/stage1/history", headers=linked).json() == []


def test_app_confirms_whatsapp_draft_against_existing_balance_without_new_work(client, linked, meta):
    work_id, line_id, payment_id = uuid4(), uuid4(), uuid4()
    stream = client.get("/api/v1/stage1/income-streams", headers=linked).json()[0]
    saved = client.post("/api/v1/stage1/captures/work", headers=linked, json={
        "envelope": {"clientRequestId": str(uuid4()), "capturedAt": "2026-12-18T04:00:00Z"},
        "incomeStreamId": stream["id"], "workEventId": str(work_id),
        "counterparty": {"displayName": "Lakshmi"},
        "lineItems": [{"id": str(line_id), "serviceLabel": "Blouse stitching", "agreedAmountPaise": 150000}],
        "payments": [{"id": str(payment_id), "amountPaise": 90000, "paymentMethod": "CASH"}],
        "allocations": [{"paymentClaimId": str(payment_id), "workLineItemId": str(line_id),
                         "allocatedPaise": 90000}],
    })
    assert saved.status_code == 201, saved.text
    text(client, "500 blouse stitching from Lakshmi cash")
    press(client, meta, "Earned from work")
    [draft] = client.get("/api/v1/whatsapp/drafts", headers=linked).json()
    before = client.get("/api/v1/stage1/history", headers=linked).json()[0]
    assert (before["work_value_paise"], before["received_paise"], before["pending_paise"]) == (
        150000, 90000, 60000)
    reply = client.post(f"/api/v1/whatsapp/drafts/{draft['id']}/confirm", headers=linked,
                        json={"settlementWorkId": str(work_id)})
    assert reply.status_code == 200, reply.text
    duplicate = client.post(f"/api/v1/whatsapp/drafts/{draft['id']}/confirm", headers=linked,
                            json={"settlementWorkId": str(work_id)})
    assert duplicate.status_code == 200
    [after] = client.get("/api/v1/stage1/history", headers=linked).json()
    assert (after["work_value_paise"], after["received_paise"], after["pending_paise"]) == (
        150000, 140000, 10000)
    detail = client.get(f"/api/v1/stage1/work-events/{work_id}/detail", headers=linked).json()
    whatsapp_payments = [payment for payment in detail["payments"] if payment["source"] == "WHATSAPP"]
    assert len(whatsapp_payments) == 1
    assert whatsapp_payments[0]["allocated_paise"] == 50000
    recent = client.get('/api/v1/whatsapp/drafts?include_saved=true', headers=linked).json()
    assert len(recent) == 1
    assert recent[0]['status'] == 'SAVED'
    assert recent[0]['workEventId'] == str(work_id)
    assert client.get('/api/v1/whatsapp/drafts', headers=linked).json() == []


def test_missing_details_are_asked_for_one_at_a_time(client, linked, meta):
    text(client, "blouse stitching")
    assert "How much" in meta.last_text()
    text(client, "450")
    assert meta.last_text() == "Did this money come to you, or did you pay it?"
    press(client, meta, "It came to me")
    assert meta.last_text() == "How was it paid?"
    press(client, meta, "UPI")
    press(client, meta, "Earned from work")
    text(client, "date 10/12")
    assert "Day: 10 Dec 2026" in meta.last_text() or "Day: 10 Dec" in meta.last_text()
    text(client, "save")
    assert meta.last_text().startswith("Saved as")


def test_meta_delivering_a_message_twice_adds_it_once(client, linked, meta):
    text(client, "500 blouse from Lakshmi cash")
    press(client, meta, "Earned from work")
    save = {
        "type": "interactive",
        "interactive": {"type": "button_reply", "button_reply": {"id": meta.choices()["Save"]}},
    }
    save["id"] = "wamid.same"
    deliver(client, save)
    sent = len(meta.sent)
    deliver(client, save)
    assert len(meta.sent) == sent
    assert len(synced(client, linked)) == 1


def test_cancel_saves_nothing(client, linked, meta):
    text(client, "500 blouse from Lakshmi cash")
    text(client, "cancel")
    assert meta.last_text() == "Cancelled. Nothing was saved."
    text(client, "save")
    assert "nothing waiting" in meta.last_text()
    assert synced(client, linked) == []


def test_an_old_button_cannot_save_a_newer_draft(client, linked, meta):
    text(client, "500 blouse from Lakshmi cash")
    press(client, meta, "Earned from work")
    old_save = meta.choices()["Save"]
    text(client, "300 saree from Meena upi")
    deliver(
        client,
        {
            "type": "interactive",
            "interactive": {"type": "button_reply", "button_reply": {"id": old_save}},
        },
    )
    assert "nothing waiting" in meta.last_text()
    assert synced(client, linked) == []


@pytest.fixture
def reads(monkeypatch):
    """The photo reader, without running OCR."""

    def reading(**change):
        values = {
            "amount_paise": 80_000,
            "paid_on": date(2026, 12, 13),
            "reference": "534712345678",
            "outcome": "SUCCESS",
            "method": "UPI",
            "received": True,
            "payer": "SYLESH PAVENDAN",
            "payee": None,
        }
        values.update(change)
        monkeypatch.setattr(whatsapp, "_read_photo", lambda data, today: ReceiptReading(**values))

    reading()
    return reading


def photo(client, meta, caption="", media="m1", data=PHOTO):
    meta.photos[media] = data
    return deliver(client, {"type": "image", "image": {"id": media, "caption": caption}})


def test_a_receipt_photo_is_kept_with_the_record(client, linked, meta, reads):
    photo(client, meta, caption="blouse")
    press(client, meta, "Earned from work")
    assert "Receipt photo: kept with the record" in meta.last_text()
    press(client, meta, "Save")

    [record] = synced(client, linked)
    assert record["receipt"]["readReference"] == "534712345678"
    assert record["versions"][0]["customerName"] == "SYLESH PAVENDAN"
    fingerprint = record["receipt"]["fingerprint"]
    assert client.get(f"/api/v1/files/{fingerprint}", headers=linked).content == PHOTO
    with client.app.state.pool.connection() as connection:
        assert connection.execute("select count(*) from payment_claims").fetchone()[0] == 1
        (payment_id,) = connection.execute("select id from payment_claims").fetchone()
        evidence = connection.execute(
            "select target_type, target_id, assertion from evidence_links"
        ).fetchone()
        assert evidence[0:2] == ("PAYMENT_CLAIM", payment_id)
        assert "534712345678" in evidence[2]
        assert connection.execute(
            "select count(*) from stage2_outbox_events where event_type = 'evidence.attached'"
        ).fetchone()[0] == 1

    photo(client, meta, caption="blouse", media="m2")
    assert "already saved" in meta.last_text()


def test_the_photo_and_the_message_disagreeing_stops_the_draft(client, linked, meta, reads):
    photo(client, meta, caption="500 blouse")
    assert "The photo says ₹800 but your message says ₹500" in meta.last_text()
    text(client, "amount 800")
    assert meta.last_text().startswith("What kind of money")


def test_failed_and_unreadable_photos_are_not_saved(client, linked, meta, reads):
    reads(outcome="FAILED")
    photo(client, meta)
    assert "failed or is still pending" in meta.last_text()
    photo(client, meta, data=b"not a picture", media="m3")
    assert "could not be read" in meta.last_text()
    deliver(client, {"type": "image", "image": {"id": "gone"}})
    assert "could not be read" in meta.last_text()


def test_unlinking_stops_messages(client, linked, meta):
    client.delete("/api/v1/whatsapp/link", headers=linked)
    text(client, "500 blouse")
    assert "not linked" in meta.last_text()


def test_whatsapp_personal_transfer_is_a_movement_not_work_income(client, linked, meta):
    text(client, "500 from family cash")
    family = next(name for name in meta.choices() if "Family" in name)
    press(client, meta, family)
    press(client, meta, "Save")
    with client.app.state.pool.connection() as connection:
        assert connection.execute("select count(*) from payment_claims").fetchone()[0] == 0
        assert connection.execute(
            "select count(*) from money_movements where category = 'PERSONAL_TRANSFER'"
        ).fetchone()[0] == 1


def test_whatsapp_expense_is_not_reported_as_a_receipt(client, linked, meta):
    text(client, "spent 300 petrol cash")
    press(client, meta, "For my work")
    press(client, meta, "Save")
    with client.app.state.pool.connection() as connection:
        assert connection.execute("select amount_paise, category from expense_claims").fetchone() == (
            30_000, "BUSINESS_EXPENSE"
        )
        assert connection.execute("select count(*) from payment_claims").fetchone()[0] == 0
        assert connection.execute(
            "select count(*) from stage2_outbox_events where event_type = 'financial.claim.committed'"
        ).fetchone()[0] == 1
    text(client, "receipts")
    assert "reported work receipts in kanakku: ₹0" in meta.last_text().lower()


@pytest.mark.parametrize("statement", [
    "Lakshmi will pay 600 next week",
    "Lakshmi not paid yet 600",
    "Lakshmi அடுத்த வாரம் தருவாங்க 600",
])
def test_promised_or_unpaid_money_never_becomes_a_whatsapp_receipt(client, linked, meta, statement):
    text(client, statement)
    assert "Nothing was saved" in meta.last_text()
    with client.app.state.pool.connection() as connection:
        assert connection.execute("select count(*) from payment_claims").fetchone()[0] == 0
        assert connection.execute("select count(*) from work_events").fetchone()[0] == 0


def test_unpaid_correction_drops_an_open_receipt_draft(client, linked, meta):
    text(client, "600 from Lakshmi cash blouse")
    assert meta.last()["type"] == "interactive"
    text(client, "not paid yet")
    assert "Nothing was saved" in meta.last_text()
    text(client, "save")
    assert "nothing waiting" in meta.last_text().lower()
    with client.app.state.pool.connection() as connection:
        assert connection.execute("select count(*) from payment_claims").fetchone()[0] == 0


def test_whatsapp_pending_query_uses_canonical_work_obligations(client, linked, meta):
    text(client, "500 blouse stitching from Lakshmi cash")
    press(client, meta, "Earned from work")
    press(client, meta, "Save")
    text(client, "pending")
    assert "Lakshmi" in meta.last_text()
    assert "Amount needs review" in meta.last_text()


def test_whatsapp_asks_before_attaching_payment_to_existing_work(client, linked, meta):
    with client.app.state.pool.connection() as connection:
        (stream_id,) = connection.execute("select id from income_streams").fetchone()
    work_id = uuid4()
    saved = client.post(
        "/api/v1/stage1/captures/work",
        headers=linked,
        json={
            "envelope": {
                "clientRequestId": str(uuid4()), "sourceType": "MANUAL",
                "capturedAt": "2026-12-17T10:00:00Z", "contentText": "Lakshmi blouse order",
                "parsedCandidate": {},
            },
            "incomeStreamId": str(stream_id), "workEventId": str(work_id),
            "counterparty": {"displayName": "Lakshmi"}, "workDate": "2026-12-17",
            "completionStatus": "COMPLETED",
            "lineItems": [{"id": str(uuid4()), "serviceLabel": "Blouse stitching", "agreedAmountPaise": 60000}],
            "payments": [], "allocations": [],
        },
    )
    assert saved.status_code == 201
    text(client, "received 600 from Lakshmi cash")
    assert "What was it for?" in meta.last_text()
    text(client, "for blouse stitching")
    press(client, meta, "Earned from work")
    assert "open work balance" in meta.last_text()
    press(client, meta, "Pay balance")
    assert meta.last_text().startswith("Saved as KNK-")
    with client.app.state.pool.connection() as connection:
        assert connection.execute("select count(*) from work_events").fetchone()[0] == 1
        assert connection.execute("select count(*) from payment_claims").fetchone()[0] == 1
        assert connection.execute(
            "select sum(allocated_paise) from allocation_claims where work_event_id = %s", (work_id,)
        ).fetchone()[0] == 60_000
        (source,) = connection.execute(
            "select s.source_type from source_observations s join payment_claims p on p.source_observation_id=s.id"
        ).fetchone()
        assert source == "WHATSAPP"


def test_whatsapp_voice_note_uses_local_asr_and_keeps_worker_review(client, linked, meta, monkeypatch):
    from app.services import local_asr

    async def transcribe(data, filename, settings):
        assert data.startswith(b"OggS")
        assert filename.endswith(".ogg")
        return {"transcript": "500 blouse stitching from Lakshmi cash", "language": "en"}

    monkeypatch.setattr(local_asr, "transcribe_audio", transcribe)
    meta.photos["voice-1"] = b"OggS synthetic voice-note payload"
    deliver(client, {"type": "audio", "audio": {"id": "voice-1", "mime_type": "audio/ogg"}})
    assert "Transcript: 500 blouse stitching from Lakshmi cash" in meta.sent[-2]["text"]["body"]
    assert "What kind of money" in meta.last_text()
    press(client, meta, "Earned from work")
    assert "Nothing is saved until you press Save" in meta.last_text()
    press(client, meta, "Save")
    with client.app.state.pool.connection() as connection:
        assert connection.execute("select source_type from capture_sessions").fetchone()[0] == "WHATSAPP"
        observed = connection.execute("select content_text from source_observations").fetchone()[0]
        assert observed == "500 blouse stitching from Lakshmi cash"
        assert connection.execute("select count(*) from payment_claims").fetchone()[0] == 1
