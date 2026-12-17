import hashlib
import hmac
import json
from datetime import date

import pytest

from app.schemas.receipt import ReceiptReading
from app.services import whatsapp
from app.services.whatsapp_client import MediaProblem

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
