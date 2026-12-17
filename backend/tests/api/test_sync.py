import copy
import hashlib
from pathlib import Path
from uuid import uuid4

import psycopg
import pytest

from app.core.config import get_settings

SYNC = "/api/v1/sync"
PHOTO = b"\x89PNG a photo"
PRINT = hashlib.sha256(PHOTO).hexdigest()


def version(number=1, **change):
    return {
        "version": number,
        "amountPaise": 50000,
        "occurredOn": "2026-12-13",
        "description": "Blouse stitching",
        "paymentMethod": "CASH",
        "category": "WORK_INCOME",
        "customerName": "Lakshmi",
        "customerPhone": None,
        "workType": "TAILOR",
        "orderedOn": None,
        "completedOn": "2026-12-12",
        "repeatCustomer": True,
        "partPayment": False,
        "notes": None,
        "cancelled": False,
        "reason": None,
        "createdAt": "2026-12-13T10:00:00.123Z",
    } | change


def answer(**change):
    return {
        "version": 1,
        "method": "WORKER_PHONE_TAP",
        "outcome": "AGREED",
        "language": "ta",
        "signature": None,
        "workDone": True,
        "amountRight": True,
        "paid": True,
        "paidPaise": 50000,
        "answeredAt": "2026-12-13T10:05:00.000Z",
        "confirmer": None,
        "device": None,
    } | change


def receipt(**change):
    return {
        "fingerprint": PRINT,
        "fileName": f"{PRINT}.png",
        "readAmountPaise": 50000,
        "readPaidOn": "2026-12-13",
        "readReference": "634712345678",
        "readOutcome": "SUCCESS",
        "addedAt": "2026-12-13T10:00:00.000Z",
    } | change


def record(**change):
    id = str(uuid4())
    return {
        "transaction": {
            "id": id,
            "publicId": f"KNK-{id[:4].upper()}-{id[4:8].upper()}",
            "direction": "IN",
            "source": "MANUAL",
            "recordedAt": "2026-12-13T10:00:00.123Z",
        },
        "versions": [version()],
        "acknowledgements": [],
        "receipt": None,
        "bill": None,
    } | change


@pytest.fixture
def push(client):
    def push(headers, *records, cursor=0, profile=None, status=200):
        body = {"cursor": cursor, "records": records, "profile": profile}
        reply = client.post(SYNC, json=body, headers=headers)
        assert reply.status_code == status, reply.text
        return reply.json()

    return push


def test_a_record_comes_back_exactly_as_it_was_sent(push, log_in):
    sent = record(
        versions=[version(), version(2, amountPaise=60000, reason="typo")],
        acknowledgements=[answer()],
        receipt=receipt(),
    )
    push(log_in(), sent)
    assert push(log_in())["records"] == [sent]


def test_sending_twice_saves_once_and_changes_nothing(push, log_in):
    headers, sent = log_in(), record(acknowledgements=[answer()])
    first = push(headers, sent)
    again = push(headers, sent, cursor=first["cursor"])
    assert again["records"] == []
    assert again["cursor"] == first["cursor"]


def test_a_second_phone_gets_only_what_is_new(push, log_in):
    one, two = log_in(), log_in()
    a, b = record(), record()
    cursor = push(one, a)["cursor"]
    assert push(two)["records"] == [a]
    push(one, b)
    assert push(two, cursor=cursor)["records"] == [b]


def test_corrections_made_on_two_phones_are_both_kept(push, log_in):
    one, two, base = log_in(), log_in(), record()
    push(one, base)
    mine, theirs = copy.deepcopy(base), copy.deepcopy(base)
    mine["versions"].append(version(2, amountPaise=60000, createdAt="2026-12-13T11:00:00.000Z"))
    theirs["versions"].append(version(2, amountPaise=70000, createdAt="2026-12-13T11:30:00.000Z"))
    # This customer agreed to 70,000, so their answer must follow that correction to its new number.
    theirs["acknowledgements"] = [answer(version=2, paidPaise=70000)]
    push(one, mine)
    merged = push(two, theirs)["records"][0]
    assert [(v["version"], v["amountPaise"]) for v in merged["versions"]] == [
        (1, 50000),
        (2, 60000),
        (3, 70000),
    ]
    assert merged["acknowledgements"][0]["version"] == 3
    assert merged["acknowledgements"][0]["outcome"] == "AGREED"


def test_one_worker_never_sees_or_changes_anothers_records(push, log_in, client):
    meena, other = log_in(), log_in("+919876500000")
    mine = record(receipt=receipt())
    push(meena, mine)
    assert push(other)["records"] == []

    # The same id sent by someone else makes their own record and leaves mine alone.
    stolen = copy.deepcopy(mine) | {"versions": [version(amountPaise=1)], "receipt": None}
    push(other, stolen)
    assert push(meena)["records"] == [mine]
    client.put(f"/api/v1/files/{PRINT}", content=PHOTO, headers=meena)
    assert client.get(f"/api/v1/files/{PRINT}", headers=other).status_code == 404


def test_a_phone_cannot_invent_an_answer_from_the_customers_phone(push, log_in):
    headers = log_in()
    reply = push(headers, record(acknowledgements=[answer(method="CUSTOMER_LINK")]))
    assert reply["records"][0]["acknowledgements"] == []


def test_a_claimed_yes_is_checked_against_the_answers(push, log_in):
    reply = push(log_in(), record(acknowledgements=[answer(paidPaise=30000, outcome="AGREED")]))
    assert reply["records"][0]["acknowledgements"][0]["outcome"] == "DISAGREED"


def test_the_same_receipt_on_two_phones_supports_one_record(push, log_in):
    headers, first, second = log_in(), record(receipt=receipt()), record(receipt=receipt())
    push(headers, first)
    reply = push(headers, second)
    assert {r["transaction"]["id"]: r["receipt"] for r in reply["records"]} == {
        first["transaction"]["id"]: receipt(),
        second["transaction"]["id"]: None,
    }


@pytest.mark.parametrize(
    "bad",
    [
        {"versions": []},
        {"versions": [version(amountPaise=0)]},
        {"versions": [version(amountPaise=5.5)]},
        {"versions": [version(category="GIFT")]},
        {"versions": [version(description="x" * 121)]},
        {"versions": [version(isAdmin=True)]},
        {"receipt": receipt(fileName="../../etc/passwd")},
        {"receipt": receipt(readOutcome="FAILED")},
    ],
)
def test_bad_records_are_refused(push, log_in, db, bad):
    push(log_in(), record(**bad), status=422)
    assert db.execute("select count(*) from transactions").fetchone() == (0,)


def test_saved_records_cannot_be_changed_or_deleted(push, log_in, db):
    push(log_in(), record())
    for query in ("update transaction_versions set amount_paise = 1", "delete from transactions"):
        with pytest.raises(psycopg.errors.RaiseException):
            db.execute(query)


def test_many_records_arrive_in_pages(push, log_in):
    headers = log_in()
    for _ in range(6):
        push(headers, *[record() for _ in range(20)])
    first = push(headers)
    assert (len(first["records"]), first["hasMore"]) == (100, True)
    second = push(headers, cursor=first["cursor"])
    assert (len(second["records"]), second["hasMore"]) == (20, False)


def test_the_newest_profile_wins(push, log_in):
    def profile(name, at):
        return {"data": {"name": name}, "updatedAt": f"2026-12-13T{at}:00.000Z"}

    headers = log_in()
    assert push(headers, profile=profile("Meena", "10:00"))["profile"] is None
    assert push(headers)["profile"]["data"]["name"] == "Meena"
    assert push(headers, profile=profile("Old", "09:00"))["profile"]["data"]["name"] == "Meena"
    assert push(headers, profile=profile("Meena S", "11:00"))["profile"] is None
    assert push(headers)["profile"]["data"]["name"] == "Meena S"


def test_a_photo_is_wanted_until_it_arrives(push, log_in, client):
    headers = log_in()
    url = f"/api/v1/files/{PRINT}"
    assert client.put(url, content=PHOTO, headers=headers).status_code == 404
    assert push(headers, record(receipt=receipt()))["wantedFiles"] == [PRINT]
    assert client.put(url, content=b"\x89PNG other", headers=headers).status_code == 422
    assert client.put(url, content=PHOTO, headers=headers).status_code == 204
    assert push(headers)["wantedFiles"] == []
    reply = client.get(url, headers=headers)
    assert (reply.content, reply.headers["content-type"]) == (PHOTO, "image/png")


def test_every_missing_photo_is_asked_for(push, log_in):
    headers = log_in()
    for start in range(0, 60, 20):
        push(
            headers,
            *[
                record(
                    receipt=receipt(
                        fingerprint=f"{n:064x}", fileName=f"{n:064x}.png", readReference=f"{n:012}"
                    )
                )
                for n in range(start, start + 20)
            ],
        )
    assert len(push(headers)["wantedFiles"]) == 60


def test_erasing_an_account_leaves_nothing_behind(push, log_in, client, db):
    headers, other = log_in(), log_in("+919876500000")
    push(other, record())
    push(headers, record(receipt=receipt(), acknowledgements=[answer()]))
    client.put(f"/api/v1/files/{PRINT}", content=PHOTO, headers=headers)
    worker = db.execute("select worker_id from files").fetchone()[0]

    assert client.delete("/api/v1/account", headers=headers).status_code == 204

    assert client.get("/api/v1/account", headers=headers).status_code == 401
    assert not (Path(get_settings().files_dir) / str(worker)).exists()
    tables = db.execute(
        "select table_name from information_schema.columns "
        "where column_name = 'worker_id' and table_schema = 'public'"
    ).fetchall()
    assert len(tables) >= 9
    for (table,) in tables:
        left = db.execute(f"select count(*) from {table} where worker_id = %s", (worker,))
        assert left.fetchone() == (0,), table
    assert len(push(other)["records"]) == 1
