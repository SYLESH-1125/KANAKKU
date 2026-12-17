"""Payments sent on WhatsApp become drafts, and a draft becomes a record only when the worker
presses Save.

A message is the worker's own word. A receipt photo is kept with the record and is judged by the
same rules as one uploaded in the app. Nothing here treats a message as proof of payment.
"""

import hashlib
import hmac
import logging
import re
import secrets
import uuid
from dataclasses import dataclass, fields
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Protocol
from uuid import UUID

from psycopg import Connection
from psycopg.rows import class_row

from app.core.errors import Problem
from app.ingestion.documents.receipt_file import (
    ReaderBusy,
    TooManyPages,
    UnreadableFile,
    read_lines,
)
from app.ingestion.documents.receipt_parser import parse_receipt
from app.ingestion.whatsapp.message_parser import (
    MessageFacts,
    parse_message,
    read_amount,
    read_day,
)
from app.schemas.account import NOTICE_VERSION
from app.schemas.receipt import ReceiptReading
from app.schemas.records import Receipt, Record, Transaction, Version
from app.services import files
from app.services.sync import _merge, lock_worker, mark_changed
from app.services.whatsapp_client import MediaProblem
from app.services.whatsapp_texts import TEXTS

log = logging.getLogger("kanakku.whatsapp")

CODE_LIFE = timedelta(minutes=10)
CODE_TRIES = 5
MESSAGES_KEPT = timedelta(days=30)
EXTENSIONS = {
    "image/png": "png",
    "image/jpeg": "jpg",
    "image/webp": "webp",
    "application/pdf": "pdf",
}
KINDS = {
    "IN": ["WORK_INCOME", "OTHER_INCOME", "LOAN_RECEIVED", "PERSONAL_TRANSFER", "REIMBURSEMENT"],
    "OUT": ["BUSINESS_EXPENSE", "HOUSEHOLD_EXPENSE", "LOAN_REPAYMENT", "PERSONAL_TRANSFER"],
}
METHODS = ("CASH", "UPI", "BANK")
# No I, L, O or U, the same letters as the app uses.
LETTERS = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"
_LINK = re.compile(r"^\s*link\s*(\d{6})\s*$", re.IGNORECASE)
_SAVE = {"save", "yes", "ok", "சேமி", "ஆம்", "सेव", "हाँ"}
_CANCEL = {"cancel", "no", "stop", "ரத்து", "இல்லை", "रद्द", "नहीं"}


class Sender(Protocol):
    def send(self, payload: dict) -> None: ...
    def media(self, media_id: str) -> bytes: ...


# Linking a WhatsApp number to an account --------------------------------------------------------


def _code_hash(key: bytes, worker: UUID, code: str) -> bytes:
    return hmac.new(key, f"whatsapp\n{worker}\n{code}".encode(), hashlib.sha256).digest()


def new_link_code(connection: Connection, key: bytes, worker: UUID, language: str) -> str:
    code = f"{secrets.randbelow(1_000_000):06d}"
    connection.execute(
        """insert into whatsapp_link_codes (worker_id, code_hash, language, expires_at)
           values (%s, %s, %s, now() + %s)
           on conflict (worker_id) do update set code_hash = excluded.code_hash,
             language = excluded.language, attempts = 0, expires_at = excluded.expires_at""",
        (worker, _code_hash(key, worker, code), language, CODE_LIFE),
    )
    return code


def is_linked(connection: Connection, worker: UUID) -> bool:
    row = connection.execute("select 1 from whatsapp_links where worker_id = %s", (worker,))
    return row.fetchone() is not None


def unlink(connection: Connection, worker: UUID) -> None:
    with connection.transaction():
        connection.execute("delete from whatsapp_links where worker_id = %s", (worker,))
        connection.execute(
            """update whatsapp_drafts set status = 'DROPPED', updated_at = now()
               where worker_id = %s and status = 'OPEN'""",
            (worker,),
        )


def _try_link(connection: Connection, key: bytes, wa_id: str, code: str) -> str | None:
    """The language of the newly linked account, or None. The code must come from the account's
    own number, so another person's code is useless on this phone."""
    with connection.transaction():
        row = connection.execute(
            """select c.worker_id, c.code_hash, c.language from whatsapp_link_codes c
               join workers w on w.id = c.worker_id
               where w.phone = %s and c.expires_at > now() and c.attempts < %s
               for update of c""",
            (f"+{wa_id}", CODE_TRIES),
        ).fetchone()
        if row is None:
            return None
        worker, expected, language = row
        if not hmac.compare_digest(expected, _code_hash(key, worker, code)):
            connection.execute(
                "update whatsapp_link_codes set attempts = attempts + 1 where worker_id = %s",
                (worker,),
            )
            return None
        connection.execute("delete from whatsapp_link_codes where worker_id = %s", (worker,))
        connection.execute(
            """insert into whatsapp_links (worker_id, wa_id, language) values (%s, %s, %s)
               on conflict (worker_id) do update set language = excluded.language,
                 linked_at = now()""",
            (worker, wa_id, language),
        )
        connection.execute(
            """insert into consents (worker_id, purpose, notice_version)
               values (%s, 'WHATSAPP', %s)""",
            (worker, NOTICE_VERSION),
        )
        return language


# Messages from Meta -----------------------------------------------------------------------------


def first_time(connection: Connection, message_id: str) -> bool:
    """True the first time a message id arrives. Meta may deliver a message again."""
    connection.execute(
        "delete from whatsapp_messages where received_at < now() - %s", (MESSAGES_KEPT,)
    )
    return (
        connection.execute(
            "insert into whatsapp_messages (id) values (%s) on conflict do nothing",
            (message_id[:200],),
        ).rowcount
        == 1
    )


@dataclass
class Draft:
    id: UUID
    worker_id: UUID
    status: str
    message_id: str
    received_at: datetime
    direction: str | None
    amount_paise: int | None
    occurred_on: date | None
    description: str | None
    payment_method: str | None
    category: str | None
    customer_name: str | None
    part_payment: bool
    conflict: str | None
    conflict_paise: int | None
    conflict_on: date | None
    fingerprint: str | None
    file_name: str | None
    read_amount_paise: int | None
    read_paid_on: date | None
    read_reference: str | None
    read_outcome: str | None
    transaction_id: UUID | None
    updated_at: datetime


@dataclass
class Context:
    connection: Connection
    sender: Sender
    key: bytes
    files_root: Path
    today: date
    wa_id: str
    worker: UUID | None = None
    language: str = "en"

    def text(self, name: str, **values: str) -> str:
        words = TEXTS.get(self.language, TEXTS["en"])
        return words.get(name, TEXTS["en"][name]).format(**values)

    def say(self, *names: str) -> None:
        self.sender.send(_text(self.wa_id, "\n\n".join(self.text(name) for name in names)))


def handle(
    connection: Connection,
    sender: Sender,
    key: bytes,
    files_root: Path,
    message: dict,
    today: date,
) -> None:
    """Answers one message. Every outcome sends the worker exactly one reply, or a question."""
    wa_id = str(message.get("from", ""))
    if not re.fullmatch(r"\d{8,15}", wa_id):
        return
    context = Context(connection, sender, key, files_root, today, wa_id)
    kind = message.get("type")
    text = (message.get("text") or {}).get("body", "") if kind == "text" else ""

    linking = _LINK.match(text)
    if linking:
        language = _try_link(connection, key, wa_id, linking.group(1))
        context.language = language or "en"
        context.say("linked" if language else "link_failed")
        return

    link = connection.execute(
        "select worker_id, language from whatsapp_links where wa_id = %s", (wa_id,)
    ).fetchone()
    if link is None:
        context.say("not_linked")
        return
    context.worker, context.language = link

    with connection.transaction():
        lock_worker(connection, context.worker)
        draft = _open_draft(connection, context.worker)
        if kind == "interactive":
            _answer_button(context, draft, message.get("interactive") or {})
        elif kind == "text":
            _answer_text(context, draft, text.strip()[:500], message)
        elif kind in ("image", "document"):
            _answer_photo(context, draft, message)
        else:
            context.say("unsupported")


def _open_draft(connection: Connection, worker: UUID) -> Draft | None:
    with connection.cursor(row_factory=class_row(Draft)) as rows:
        return rows.execute(
            "select * from whatsapp_drafts where worker_id = %s and status = 'OPEN'", (worker,)
        ).fetchone()


def _update(context: Context, draft: Draft, **changes) -> Draft:
    for name, value in changes.items():
        setattr(draft, name, value)
    names = [one.name for one in fields(Draft) if one.name in changes]
    assignments = ", ".join(f"{name} = %({name})s" for name in names)
    context.connection.execute(
        f"update whatsapp_drafts set {assignments}, updated_at = now() where id = %(id)s",
        {**changes, "id": draft.id},
    )
    return draft


def _drop(context: Context, draft: Draft) -> None:
    _update(context, draft, status="DROPPED")
    _forget_photo(context, draft)


def _forget_photo(context: Context, draft: Draft) -> None:
    """A photo is removed with its draft, unless a saved record uses it."""
    if not draft.fingerprint:
        return
    used = context.connection.execute(
        "select 1 from receipts where worker_id = %s and fingerprint = %s",
        (draft.worker_id, draft.fingerprint),
    ).fetchone()
    if not used:
        (context.files_root / str(draft.worker_id) / draft.fingerprint).unlink(missing_ok=True)


def _new_draft(context: Context, previous: Draft | None, message: dict, **values) -> Draft:
    if previous:
        _drop(context, previous)
    stamp = str(message.get("timestamp", ""))
    received = datetime.fromtimestamp(int(stamp), UTC) if stamp.isdigit() else datetime.now(UTC)
    with context.connection.cursor(row_factory=class_row(Draft)) as rows:
        draft = rows.execute(
            """insert into whatsapp_drafts (worker_id, status, message_id, received_at)
               values (%s, 'OPEN', %s, %s) returning *""",
            (context.worker, str(message.get("id", ""))[:200], received),
        ).fetchone()
    return _update(context, draft, **values) if values else draft


# Answers ---------------------------------------------------------------------------------------


def _facts_values(facts: MessageFacts, today: date) -> dict:
    values = {
        name: getattr(facts, name)
        for name in (
            "amount_paise",
            "occurred_on",
            "payment_method",
            "direction",
            "customer_name",
            "description",
        )
        if name in facts.said
    }
    if facts.part_payment:
        values["part_payment"] = True
    values.setdefault("occurred_on", today)
    return values


def _answer_text(context: Context, draft: Draft | None, text: str, message: dict) -> None:
    lowered = text.lower()
    if lowered in _SAVE:
        if draft:
            _try_save(context, draft)
        else:
            context.say("nothing_open")
        return
    if lowered in _CANCEL:
        if draft:
            _drop(context, draft)
            context.say("dropped")
        else:
            context.say("nothing_open")
        return
    if draft:
        change = _correction(context, draft, text)
        if change is not None:
            _ask_next(context, _update(context, draft, **change))
            return
    facts = parse_message(text, context.today)
    if facts.amount_paise is None and not facts.several_amounts and not facts.description:
        context.say("not_understood", "change_help" if draft else "nothing_open")
        return
    if draft:
        context.say("replaced")
    new = _new_draft(context, draft, message, **_facts_values(facts, context.today))
    _ask_next(context, new, several=facts.several_amounts)


def _correction(context: Context, draft: Draft, text: str) -> dict | None:
    """A change to the open draft, or None when the text is not one."""
    lowered = text.lower()
    command, _, rest = lowered.partition(" ")
    original_rest = text.partition(" ")[2].strip()
    if command in ("amount", "தொகை", "रकम") or read_amount(text) is not None:
        amount = read_amount(rest if command in ("amount", "தொகை", "रकम") else text)
        return {"amount_paise": amount, "conflict": None} if amount else None
    if command in ("date", "day", "நாள்", "दिन") or read_day(text, context.today):
        day = read_day(rest if command in ("date", "day", "நாள்", "दिन") else text, context.today)
        return {"occurred_on": day, "conflict": None} if day else None
    if lowered in ("cash", "upi", "bank", "gpay", "phonepe", "paytm"):
        return {"payment_method": {"cash": "CASH", "bank": "BANK"}.get(lowered, "UPI")}
    if command == "name" and original_rest:
        return {"customer_name": original_rest[:60]}
    if command in ("for", "work") and original_rest:
        return {"description": original_rest[:120]}
    if lowered in ("part payment", "part", "advance"):
        return {"part_payment": True}
    if lowered in ("full payment", "full"):
        return {"part_payment": False}
    if _next_step(draft) == "description" and read_amount(text) is None:
        return {"description": text[:120]}
    return None


def _answer_button(context: Context, draft: Draft | None, interactive: dict) -> None:
    chosen = interactive.get("button_reply") or interactive.get("list_reply") or {}
    action, _, rest = str(chosen.get("id", "")).partition(":")
    draft_id, _, value = rest.partition(":")
    if draft is None or str(draft.id) != draft_id:
        context.say("nothing_open")
        return
    if action == "save":
        _try_save(context, draft)
    elif action == "drop":
        _drop(context, draft)
        context.say("dropped")
    elif action == "change":
        context.say("change_help")
    elif action == "dir" and value in KINDS:
        category = draft.category if draft.category in KINDS[value] else None
        _ask_next(context, _update(context, draft, direction=value, category=category))
    elif action == "method" and value in METHODS:
        _ask_next(context, _update(context, draft, payment_method=value))
    elif action == "kind" and draft.direction and value in KINDS[draft.direction]:
        _ask_next(context, _update(context, draft, category=value))
    else:
        _ask_next(context, draft)


def _read_photo(data: bytes, today: date) -> ReceiptReading:
    return parse_receipt(read_lines(data), today=today)


def _answer_photo(context: Context, draft: Draft | None, message: dict) -> None:
    media = message.get(message.get("type")) or {}
    try:
        data = context.sender.media(str(media.get("id", "")))
    except MediaProblem:
        context.say("photo_failed")
        return
    kind = files.content_type(data)
    if kind not in EXTENSIONS:
        context.say("photo_failed")
        return
    fingerprint = hashlib.sha256(data).hexdigest()
    try:
        reading = _read_photo(data, context.today)
    except ReaderBusy:
        context.say("busy")
        return
    except (UnreadableFile, TooManyPages):
        context.say("photo_failed")
        return
    if reading.outcome in ("FAILED", "PENDING"):
        context.say("failed_payment")
        return
    used = context.connection.execute(
        """select 1 from receipts where worker_id = %s
           and (fingerprint = %s or (read_reference is not null and read_reference = %s))""",
        (context.worker, fingerprint, reading.reference),
    ).fetchone()
    if used:
        context.say("photo_used")
        return

    path = context.files_root / str(context.worker) / fingerprint
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)
    values: dict = {
        "fingerprint": fingerprint,
        "file_name": f"{fingerprint}.{EXTENSIONS[kind]}",
        "read_amount_paise": reading.amount_paise,
        "read_paid_on": reading.paid_on,
        "read_reference": reading.reference,
        "read_outcome": "SUCCESS" if reading.outcome == "SUCCESS" else "UNKNOWN",
        "amount_paise": reading.amount_paise,
        "occurred_on": reading.paid_on or context.today,
        "payment_method": reading.method if reading.outcome == "SUCCESS" else None,
        "direction": {True: "IN", False: "OUT"}.get(reading.received),
        "customer_name": (reading.payer if reading.received else reading.payee) or None,
    }
    caption = str(media.get("caption") or "").strip()
    several = False
    if caption:
        facts = parse_message(caption, context.today)
        several = facts.several_amounts and not values["amount_paise"]
        said = _facts_values(facts, context.today)
        if "occurred_on" not in facts.said:
            said.pop("occurred_on")
        for name, value in said.items():
            if name == "amount_paise" and values["amount_paise"] not in (None, value):
                values.update(conflict="AMOUNT", conflict_paise=value)
            elif name == "occurred_on" and reading.paid_on not in (None, value):
                values.update(conflict="DATE", conflict_on=value)
            elif name in ("payment_method", "customer_name") and values.get(name):
                continue
            else:
                values[name] = value
    if values.get("customer_name"):
        values["customer_name"] = values["customer_name"][:60]
    if draft:
        context.say("replaced")
    new = _new_draft(context, draft, message, **values)
    _ask_next(context, new, several=several)


# Questions -------------------------------------------------------------------------------------


def _next_step(draft: Draft) -> str:
    if draft.conflict:
        return "conflict"
    if not draft.amount_paise:
        return "amount"
    if not draft.direction:
        return "direction"
    if not draft.payment_method:
        return "method"
    if not draft.description:
        return "description"
    if not draft.category or draft.category not in KINDS[draft.direction]:
        return "kind"
    return "check"


def _ask_next(context: Context, draft: Draft, several: bool = False) -> None:
    step = _next_step(draft)
    wa_id, draft_id = context.wa_id, draft.id
    if step == "conflict":
        if draft.conflict == "AMOUNT":
            read, said = draft.amount_paise or 0, draft.conflict_paise or 0
            context.sender.send(
                _text(
                    wa_id,
                    context.text(
                        "conflict_amount",
                        read=rupees(read),
                        said=rupees(said),
                        plain=str(read // 100),
                    ),
                )
            )
        else:
            read_on, said_on = draft.occurred_on, draft.conflict_on
            context.sender.send(
                _text(
                    wa_id,
                    context.text(
                        "conflict_date",
                        read=_day(read_on),
                        said=_day(said_on),
                        plain=read_on.strftime("%d/%m/%Y") if read_on else "",
                    ),
                )
            )
    elif step == "amount":
        context.say("several_amounts" if several else "ask_amount")
    elif step == "direction":
        context.sender.send(
            _buttons(
                wa_id,
                context.text("ask_direction"),
                [
                    (f"dir:{draft_id}:IN", context.text("came")),
                    (f"dir:{draft_id}:OUT", context.text("went")),
                ],
            )
        )
    elif step == "method":
        context.sender.send(
            _buttons(
                wa_id,
                context.text("ask_method"),
                [(f"method:{draft_id}:{one}", context.text(one)) for one in METHODS],
            )
        )
    elif step == "description":
        context.say("ask_description")
    elif step == "kind":
        rows = [(f"kind:{draft_id}:{one}", context.text(one)) for one in KINDS[draft.direction]]
        context.sender.send(_list(wa_id, context.text("ask_kind"), context.text("choose"), rows))
    else:
        context.sender.send(
            _buttons(
                wa_id,
                _summary(context, draft),
                [
                    (f"save:{draft_id}", context.text("save")),
                    (f"change:{draft_id}", context.text("change")),
                    (f"drop:{draft_id}", context.text("cancel")),
                ],
            )
        )


def _summary(context: Context, draft: Draft) -> str:
    lines = [
        context.text("check"),
        f"{context.text('amount')}: {rupees(draft.amount_paise or 0)}",
        f"{context.text('day')}: {_day(draft.occurred_on)}",
        f"{context.text('for')}: {draft.description}",
        f"{context.text('method')}: {context.text(draft.payment_method or 'OTHER')}",
    ]
    if draft.customer_name:
        lines.append(f"{context.text('person')}: {draft.customer_name}")
    lines.append(f"{context.text('kind')}: {context.text(draft.category or 'OTHER')}")
    if draft.part_payment:
        lines.append(f"{context.text('part')}: {context.text('yes')}")
    if draft.fingerprint:
        lines.append(f"{context.text('photo')}: {context.text('photo_kept')}")
    else:
        lines += ["", context.text("own_word")]
    lines += ["", context.text("not_saved_yet")]
    return "\n".join(lines)[:1024]


def _try_save(context: Context, draft: Draft) -> None:
    if _next_step(draft) != "check":
        _ask_next(context, draft)
        return
    record_id = save_draft(context.connection, context.files_root, draft)
    _update(context, draft, status="SAVED", transaction_id=record_id)
    public_id = context.connection.execute(
        "select public_id from transactions where worker_id = %s and id = %s",
        (draft.worker_id, record_id),
    ).fetchone()[0]
    context.sender.send(_text(context.wa_id, context.text("saved", id=public_id)))


def save_draft(connection: Connection, files_root: Path, draft: Draft) -> UUID:
    """Adds the record, through the same merge the phones use. The caller holds the worker lock."""
    now = datetime.now(UTC)
    now = now.replace(microsecond=now.microsecond // 1000 * 1000)
    code = "".join(secrets.choice(LETTERS) for _ in range(8))
    record_id = uuid.uuid4()
    receipt = None
    if draft.fingerprint and draft.file_name and draft.read_outcome:
        receipt = Receipt(
            fingerprint=draft.fingerprint,
            file_name=draft.file_name,
            read_amount_paise=draft.read_amount_paise,
            read_paid_on=draft.read_paid_on,
            read_reference=draft.read_reference,
            read_outcome=draft.read_outcome,
            added_at=now,
        )
    record = Record(
        transaction=Transaction(
            id=record_id,
            public_id=f"KNK-{code[:4]}-{code[4:]}",
            direction=draft.direction,
            source="WHATSAPP",
            recorded_at=now,
        ),
        versions=[
            Version(
                version=1,
                amount_paise=draft.amount_paise,
                occurred_on=draft.occurred_on,
                description=draft.description,
                payment_method=draft.payment_method,
                category=draft.category,
                customer_name=draft.customer_name,
                customer_phone=None,
                work_type=None,
                ordered_on=None,
                completed_on=None,
                repeat_customer=None,
                part_payment=draft.part_payment,
                notes=None,
                cancelled=False,
                reason=None,
                created_at=now,
            )
        ],
        acknowledgements=[],
        receipt=receipt,
        bill=None,
    )
    _merge(connection, draft.worker_id, record)
    mark_changed(connection, draft.worker_id, record_id)
    if receipt:
        path = files_root / str(draft.worker_id) / receipt.fingerprint
        kept = connection.execute(
            "select 1 from receipts where worker_id = %s and transaction_id = %s",
            (draft.worker_id, record_id),
        ).fetchone()
        if kept and path.exists():
            files.save(
                connection, files_root, draft.worker_id, receipt.fingerprint, path.read_bytes()
            )
    return record_id


# Message shapes --------------------------------------------------------------------------------


def rupees(paise: int) -> str:
    whole, part = divmod(paise, 100)
    digits = str(whole)
    if len(digits) > 3:
        head, tail = digits[:-3], digits[-3:]
        groups = []
        while len(head) > 2:
            groups.insert(0, head[-2:])
            head = head[:-2]
        digits = ",".join(([head] if head else []) + groups + [tail])
    return f"₹{digits}" + (f".{part:02d}" if part else "")


def _day(day: date | None) -> str:
    return day.strftime("%d %b %Y") if day else ""


def _text(wa_id: str, body: str) -> dict:
    return {"to": wa_id, "type": "text", "text": {"body": body[:4096]}}


def _buttons(wa_id: str, body: str, buttons: list[tuple[str, str]]) -> dict:
    return {
        "to": wa_id,
        "type": "interactive",
        "interactive": {
            "type": "button",
            "body": {"text": body[:1024]},
            "action": {
                "buttons": [
                    {"type": "reply", "reply": {"id": id, "title": title[:20]}}
                    for id, title in buttons[:3]
                ]
            },
        },
    }


def _list(wa_id: str, body: str, button: str, rows: list[tuple[str, str]]) -> dict:
    return {
        "to": wa_id,
        "type": "interactive",
        "interactive": {
            "type": "list",
            "body": {"text": body[:1024]},
            "action": {
                "button": button[:20],
                "sections": [
                    {"rows": [{"id": id, "title": title[:24]} for id, title in rows[:10]]}
                ],
            },
        },
    }


def check_signature(app_secret: str, body: bytes, header: str | None) -> None:
    """Meta signs every delivery with the app secret. Anything else is refused."""
    expected = "sha256=" + hmac.new(app_secret.encode(), body, hashlib.sha256).hexdigest()
    if not header or not hmac.compare_digest(expected, header):
        raise Problem(401, "BAD_SIGNATURE", "This request was not signed by Meta.")
