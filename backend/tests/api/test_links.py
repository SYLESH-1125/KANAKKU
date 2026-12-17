import pytest

from app.sharing.customer_page import WORDS, rupees
from tests.api.test_sync import push, record, version  # noqa: F401

YES = {
    "work_done": "yes",
    "amount_right": "yes",
    "paid": "yes",
    "amount": "500",
    "phone": "98400 12345",
}


@pytest.fixture
def linked(client, log_in, push):  # noqa: F811
    """A saved record and a link to it."""

    def linked(language="en", profile=None, **change):
        headers, sent = log_in(), record(versions=[version(**change)])
        push(headers, sent, profile=profile)
        reply = client.post(
            f"/api/v1/records/{sent['transaction']['id']}/link",
            json={"language": language},
            headers=headers,
        )
        return headers, sent, reply.json()["path"]

    return linked


def test_a_customer_answers_and_the_worker_receives_it(client, linked, push):  # noqa: F811
    headers, _, path = linked()
    cursor = push(headers)["cursor"]
    page = client.get(path)
    assert "₹500" in page.text
    assert "Blouse stitching" in page.text

    assert "Thank you" in client.post(path, data=YES).text

    answers = push(headers, cursor=cursor)["records"][0]["acknowledgements"]
    assert len(answers) == 1
    codes = {key: answers[0].pop(key) for key in ("confirmer", "device")}
    assert all(len(code) == 16 and "98400" not in code for code in codes.values())
    assert answers[0] | {"answeredAt": None} == {
        "version": 1,
        "method": "CUSTOMER_LINK",
        "outcome": "AGREED",
        "language": "en",
        "signature": None,
        "workDone": True,
        "amountRight": True,
        "paid": True,
        "paidPaise": 50000,
        "answeredAt": None,
    }


def test_a_link_is_answered_once(client, linked, db):
    _, _, path = linked()
    client.get(path)
    client.get(path)  # Opening it, or a message app previewing it, does not use it up.
    assert client.post(path, data=YES).status_code == 200
    assert client.post(path, data=YES | {"paid": "no"}).status_code == 410
    assert client.get(path).status_code == 410
    assert db.execute("select count(*) from acknowledgements").fetchone() == (1,)


@pytest.mark.parametrize(
    ("change", "outcome", "paise"),
    [
        ({"amount": "300"}, "DISAGREED", 30000),
        ({"work_done": "no"}, "DISAGREED", 50000),
        ({"amount_right": "no"}, "DISAGREED", 50000),
        ({"paid": "no", "amount": ""}, "DISAGREED", 0),
        ({"amount": "₹ 500.00"}, "AGREED", 50000),
    ],
)
def test_outcomes(client, linked, db, change, outcome, paise):
    _, _, path = linked()
    client.post(path, data=YES | change)
    assert db.execute("select outcome, paid_paise from acknowledgements").fetchall() == [
        (outcome, paise)
    ]


@pytest.mark.parametrize(
    "change",
    [
        {"work_done": ""},
        {"paid": "maybe"},
        {"amount": ""},
        {"amount": "lots"},
        {"amount": "0"},
        {"phone": ""},
        {"phone": "12345"},
    ],
)
def test_unclear_answers_are_asked_again(client, linked, db, change):
    _, _, path = linked()
    reply = client.post(path, data=YES | change)
    assert reply.status_code == 422
    assert WORDS["en"]["missing"] in reply.text
    assert db.execute("select count(*) from acknowledgements").fetchone() == (0,)


def test_a_link_ends_when_the_record_changes(client, linked, push):  # noqa: F811
    headers, sent, path = linked()
    sent["versions"].append(version(2, amountPaise=90000, createdAt="2026-12-13T12:00:00.000Z"))
    push(headers, sent)
    assert client.get(path).status_code == 410
    assert client.post(path, data=YES).status_code == 410


def test_old_and_replaced_links_do_not_work(client, linked, db):
    headers, sent, first = linked(language="hi")
    second = client.post(
        f"/api/v1/records/{sent['transaction']['id']}/link",
        json={"language": "hi"},
        headers=headers,
    ).json()["path"]
    ended = client.get(first)
    assert ended.status_code == 410
    assert WORDS["hi"]["gone"] in ended.text
    assert client.get(second).status_code == 200
    db.execute("update customer_links set expires_at = now()")
    assert client.get(second).status_code == 410


def test_a_guessed_link_shows_nothing(client):
    assert client.get("/c/guess").status_code == 410


def test_only_the_owner_can_make_a_link(client, linked, log_in):
    _, sent, _ = linked()
    other = log_in("+919876500000")
    url = f"/api/v1/records/{sent['transaction']['id']}/link"
    assert client.post(url, json={"language": "en"}, headers=other).status_code == 404
    assert client.post(url, json={"language": "en"}).status_code == 401


def test_typed_words_cannot_add_code_and_the_page_is_locked_down(client, linked):
    profile = {"data": {"name": "<b>Meena</b>"}, "updatedAt": "2026-12-13T10:00:00.000Z"}
    _, _, path = linked(description="<script>bad()</script>", profile=profile)
    page = client.get(path)
    assert "<script>" not in page.text
    assert "<b>" not in page.text
    assert "&lt;b&gt;Meena" in page.text
    assert "default-src 'none'" in page.headers["content-security-policy"]
    assert page.headers["referrer-policy"] == "no-referrer"
    assert page.headers["cache-control"] == "no-store"


def test_the_page_does_not_show_the_workers_phone_or_other_records(client, linked):
    _, _, path = linked()
    assert "98765" not in client.get(path).text


def test_every_language_has_every_word():
    assert WORDS["ta"].keys() == WORDS["hi"].keys() == WORDS["en"].keys()


@pytest.mark.parametrize(
    ("paise", "text"),
    [
        (50000, "₹500"),
        (4550, "₹45.50"),
        (10000000, "₹1,00,000"),
        (999999950, "₹99,99,999.50"),
        (5, "₹0.05"),
    ],
)
def test_rupees(paise, text):
    assert rupees(paise) == text


def test_the_worker_cannot_answer_their_own_link(client, linked, db):
    _, _, path = linked()
    for own in ("9876543210", "+91 98765 43210", "098765 43210"):
        reply = client.post(path, data=YES | {"phone": own})
        assert reply.status_code == 422
        assert WORDS["en"]["own"] in reply.text
    assert db.execute("select count(*) from acknowledgements").fetchone() == (0,)


def test_one_person_gives_the_same_code_and_others_a_different_one(client, linked, db):
    first, second, third = linked(), linked(), linked()
    client.post(first[2], data=YES)
    client.post(second[2], data=YES)
    client.cookies.clear()
    client.post(third[2], data=YES | {"phone": "91234 56789"})
    rows = db.execute("select confirmer, device from acknowledgements order by id").fetchall()
    assert rows[0] == rows[1]
    assert rows[2][0] != rows[0][0] and rows[2][1] != rows[0][1]


def test_a_phone_cannot_send_its_own_codes(client, linked, push, db):  # noqa: F811
    headers, sent, _ = linked()
    tap = {
        "version": 1,
        "method": "WORKER_PHONE_TAP",
        "outcome": "AGREED",
        "language": "en",
        "signature": None,
        "workDone": True,
        "amountRight": True,
        "paid": True,
        "paidPaise": 50000,
        "answeredAt": "2026-12-13T10:00:00.000Z",
        "confirmer": "made-up",
        "device": "made-up",
    }
    push(headers, sent | {"acknowledgements": [tap]})
    assert db.execute("select confirmer, device from acknowledgements").fetchall() == [(None, None)]
