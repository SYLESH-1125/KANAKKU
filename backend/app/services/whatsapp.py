"""Payments sent on WhatsApp become drafts, and a draft becomes a record only when the worker
presses Save.

A message is the worker's own word. A receipt photo is kept with the record and is judged by the
same rules as one uploaded in the app. Nothing here treats a message as proof of payment.
"""

import asyncio
import hashlib
import hmac
import logging
import re
import secrets
import uuid
from dataclasses import dataclass, fields
from datetime import UTC, date, datetime, time, timedelta
from pathlib import Path
from typing import Protocol
from uuid import UUID, uuid5
from zoneinfo import ZoneInfo

from psycopg import Connection
from psycopg.rows import class_row
from psycopg.types.json import Jsonb

from app.core.config import Settings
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
from app.schemas.stage1 import (
    AllocationInput,
    CaptureEnvelope,
    CounterpartyInput,
    ExpenseCaptureCreate,
    MovementCaptureCreate,
    PaymentInput,
    WorkCaptureCreate,
    WorkLineInput,
    WorkPaymentCreate,
)
from app.services import files, stage1
from app.services.service_matching import match_service
from app.services.sync import _merge, load_records, lock_worker, mark_changed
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
OCCUPATION_HINTS = {
    "TAILOR": ("blouse", "stitch", "alteration", "dress", "tailor"),
    "TUTOR": ("tuition", "student", "class fee", "teaching"),
    "DAIRY": ("milk", "dairy", "litre", "liter", "cooperative"),
    "DELIVERY": ("delivery", "platform payout", "rider", "ride"),
}
# No I, L, O or U, the same letters as the app uses.
LETTERS = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"
INDIA = ZoneInfo("Asia/Kolkata")
_LINK = re.compile(r"^\s*link\s*(\d{6})\s*$", re.IGNORECASE)
_SAVE = {"save", "yes", "ok", "சேமி", "ஆம்", "सेव", "हाँ"}
_CANCEL = {"cancel", "no", "stop", "ரத்து", "இல்லை", "रद्द", "नहीं"}
_UNRECEIVED = re.compile(
    r"\b(?:not\s+paid(?:\s+yet)?|not\s+received|unpaid|will\s+(?:pay|send|transfer|give)|"
    r"pay\s+later|payment\s+later|next\s+week|tomorrow|still\s+owed|yet\s+to\s+pay|"
    r"பணம்\s*தரவில்லை|இன்னும்\s*தரவில்லை|தருவாங்க|கொடுப்பார்கள்|பாக்கி\s*பின்னர்|"
    r"अभी\s+तक\s+नहीं\s+दिया|बाद\s+में\s+देंगे|अगले\s+हफ्ते)\b",
    re.IGNORECASE,
)


class Sender(Protocol):
    def send(self, payload: dict) -> None: ...
    def media(self, media_id: str) -> bytes: ...


# Linking a WhatsApp number to an account --------------------------------------------------------


def _code_hash(key: bytes, worker: UUID, code: str) -> bytes:
    return hmac.new(key, f"whatsapp\n{worker}\n{code}".encode(), hashlib.sha256).digest()


def mask_number(wa_id: str) -> str:
    return f"+{wa_id[:2]}••••••{wa_id[-4:]}"


def suggested_occupation(description: str | None) -> str | None:
    words = (description or "").casefold()
    matches = [code for code, hints in OCCUPATION_HINTS.items() if any(hint in words for hint in hints)]
    return matches[0] if len(matches) == 1 else None


def link_status(connection: Connection, worker: UUID) -> tuple[str | None, str | None, datetime | None]:
    linked = connection.execute(
        "select wa_id from whatsapp_links where worker_id=%s", (worker,)
    ).fetchone()
    pending = connection.execute(
        """select intended_wa_id,expires_at from whatsapp_link_codes
           where worker_id=%s and expires_at>now() and attempts<%s""", (worker, CODE_TRIES)
    ).fetchone()
    return linked[0] if linked else None, pending[0] if pending else None, pending[1] if pending else None


def new_link_code(
    connection: Connection, key: bytes, worker: UUID, language: str,
    intended_number: str | None = None, replace_existing: bool = False,
    demo_enabled: bool = False, allow_shared_demo: bool = False,
) -> tuple[str, str]:
    with connection.transaction():
        intended = (intended_number or connection.execute(
            "select phone from workers where id=%s", (worker,)
        ).fetchone()[0]).removeprefix("+")
        connection.execute("select pg_advisory_xact_lock(hashtextextended(%s, 0))", (intended,))
        return _new_link_code_tx(connection, key, worker, language, intended_number,
                                 replace_existing, demo_enabled, allow_shared_demo)


def _new_link_code_tx(
    connection: Connection, key: bytes, worker: UUID, language: str,
    intended_number: str | None, replace_existing: bool,
    demo_enabled: bool, allow_shared_demo: bool,
) -> tuple[str, str]:
    account = connection.execute(
        "select phone,demo_synthetic from workers where id=%s", (worker,)
    ).fetchone()
    if account is None:
        raise Problem(401, "SIGN_IN", "Sign in again.")
    phone, demo_synthetic = account
    intended = (intended_number or phone).removeprefix("+")
    if demo_synthetic and (not demo_enabled or not allow_shared_demo):
        raise Problem(403, "DEMO_LINK_RESTRICTED",
                      "Demo linking needs development mode and shared-workspace confirmation.")
    current = connection.execute(
        "select wa_id from whatsapp_links where worker_id=%s", (worker,)
    ).fetchone()
    if current and not replace_existing:
        raise Problem(409, "REPLACE_CONFIRMATION_REQUIRED", "Confirm replacement before linking.")
    occupied = connection.execute(
        "select 1 from whatsapp_links where wa_id=%s and worker_id<>%s", (intended, worker)
    ).fetchone()
    if occupied:
        raise Problem(409, "NUMBER_UNAVAILABLE", "This number cannot be linked.")
    connection.execute("delete from whatsapp_link_codes where expires_at<=now()")
    pending_other = connection.execute(
        "select 1 from whatsapp_link_codes where intended_wa_id=%s and worker_id<>%s",
        (intended, worker),
    ).fetchone()
    if pending_other:
        raise Problem(409, "NUMBER_UNAVAILABLE", "This number cannot be linked.")
    recent = connection.execute(
        "select 1 from whatsapp_link_codes where worker_id=%s and created_at>now()-interval '15 seconds'",
        (worker,),
    ).fetchone()
    if recent:
        raise Problem(429, "LINK_TOO_SOON", "Wait before requesting another code.")
    code = f"{secrets.randbelow(1_000_000):06d}"
    connection.execute(
        """insert into whatsapp_link_codes (worker_id, code_hash, language, intended_wa_id, expires_at)
           values (%s, %s, %s, %s, now() + %s)
           on conflict (worker_id) do update set code_hash = excluded.code_hash,
             language = excluded.language, intended_wa_id = excluded.intended_wa_id,
             attempts = 0, expires_at = excluded.expires_at, created_at = now()""",
        (worker, _code_hash(key, worker, code), language, intended, CODE_LIFE),
    )
    return code, intended


def cancel_link_code(connection: Connection, worker: UUID) -> None:
    connection.execute("delete from whatsapp_link_codes where worker_id=%s", (worker,))


def is_linked(connection: Connection, worker: UUID) -> bool:
    row = connection.execute("select 1 from whatsapp_links where worker_id = %s", (worker,))
    return row.fetchone() is not None


def unlink(connection: Connection, worker: UUID) -> None:
    with connection.transaction():
        cancel_link_code(connection, worker)
        connection.execute("delete from whatsapp_links where worker_id = %s", (worker,))
        connection.execute(
            """update whatsapp_drafts set status = 'DROPPED', updated_at = now()
               where worker_id = %s and status = 'OPEN'""",
            (worker,),
        )


def _try_link(connection: Connection, key: bytes, wa_id: str, code: str) -> str | None:
    """The language of the newly linked account, or None. The code must come from the account's
    selected number, so another person's code is useless on this phone."""
    with connection.transaction():
        connection.execute("select pg_advisory_xact_lock(hashtextextended(%s, 0))", (wa_id,))
        row = connection.execute(
            """select c.worker_id, c.code_hash, c.language from whatsapp_link_codes c
               where c.intended_wa_id = %s and c.expires_at > now() and c.attempts < %s
               for update of c""",
            (wa_id, CODE_TRIES),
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
        other = connection.execute(
            "select 1 from whatsapp_links where wa_id=%s and worker_id<>%s", (wa_id, worker)
        ).fetchone()
        if other:
            return None
        old = connection.execute(
            "select wa_id from whatsapp_links where worker_id=%s", (worker,)
        ).fetchone()
        if old and old[0] != wa_id:
            connection.execute(
                """update whatsapp_drafts set status='DROPPED',updated_at=now()
                   where worker_id=%s and status='OPEN'""", (worker,)
            )
        connection.execute("delete from whatsapp_link_codes where worker_id = %s", (worker,))
        connection.execute(
            """insert into whatsapp_links (worker_id, wa_id, language) values (%s, %s, %s)
               on conflict (worker_id) do update set wa_id = excluded.wa_id,
                 language = excluded.language,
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


def enqueue_inbound(connection: Connection, message: dict) -> bool:
    """Store a validated message before webhook ACK; an old failed row remains retryable."""
    message_id = str(message["id"])[:200]
    return connection.execute(
        """insert into whatsapp_messages(id,payload,processing_status,next_attempt_at)
           values (%s,%s,'PENDING',now()) on conflict(id) do nothing""",
        (message_id, Jsonb(message)),
    ).rowcount == 1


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
    source_text: str | None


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
        payload = _text(self.wa_id, "\n\n".join(self.text(name) for name in names))
        if strict := getattr(self.sender, "send_strict", None):
            strict(payload)
        elif self.sender.send(payload) is False:
            raise RuntimeError("WHATSAPP_REPLY_REJECTED")


def handle(
    connection: Connection,
    sender: Sender,
    key: bytes,
    files_root: Path,
    message: dict,
    today: date,
    settings: Settings | None = None,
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
        if draft is None and kind == "text" and _answer_account_query(context, text.strip()):
            return
        if kind == "interactive":
            _answer_button(context, draft, message.get("interactive") or {})
        elif kind == "text":
            _answer_text(context, draft, text.strip()[:500], message)
        elif kind in ("image", "document"):
            _answer_photo(context, draft, message)
        elif kind == "audio":
            _answer_voice(context, draft, message, settings)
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


def _answer_account_query(context: Context, text: str) -> bool:
    """Read-only account commands. All queries are scoped to the linked worker."""
    command = " ".join(text.casefold().split())
    if command in {"pending", "dues", "balance", "பாக்கி", "நிலுவை", "बकाया"}:
        items = stage1.list_receivables(context.connection, context.worker)
        if not items:
            context.say("no_pending")
            return True
        lines = [context.text("pending_header")]
        for item in items[:5]:
            who = item.counterparty_name or context.text("unknown_person")
            amount = (
                rupees(item.outstanding_paise)
                if item.outstanding_paise is not None
                else context.text("amount_unknown")
            )
            lines.append(f"• {who}: {item.description} — {amount}")
        context.sender.send(_text(context.wa_id, "\n".join(lines)))
        return True
    if command in {"receipts", "income", "received", "வரவு", "आय"}:
        (total,) = context.connection.execute(
            """select coalesce(sum(amount_paise), 0) from payment_claims
               where worker_id = %s and reported_status = 'REPORTED_RECEIVED'
                 and financial_class = 'WORK_INCOME'""",
            (context.worker,),
        ).fetchone()
        rows = context.connection.execute(
            """select distinct on (p.id) p.amount_paise, p.payment_method, p.paid_at
               from payment_claims p where p.worker_id = %s
                 and p.reported_status = 'REPORTED_RECEIVED' and p.financial_class = 'WORK_INCOME'
               order by p.id, p.paid_at desc nulls last""",
            (context.worker,),
        ).fetchall()
        recent = sorted(rows, key=lambda row: row[2] or datetime.min.replace(tzinfo=UTC), reverse=True)[:5]
        lines = [context.text("receipts_header", amount=rupees(total))]
        lines.extend(
            f"• {rupees(row[0])} · {context.text(row[1] if row[1] in METHODS else 'OTHER')}"
            for row in recent
        )
        context.sender.send(_text(context.wa_id, "\n".join(lines)))
        return True
    if command in {"inbox", "actions", "செயல்கள்", "कार्रवाई"}:
        (count,) = context.connection.execute(
            """select count(*) from income_inbox_actions where worker_id = %s
               and status in ('OPEN', 'IN_PROGRESS')""",
            (context.worker,),
        ).fetchone()
        context.say("inbox_empty" if count == 0 else "inbox_count", count=str(count))
        return True
    if command in {"help", "உதவி", "मदद"}:
        context.say("help")
        return True
    return False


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
    return values


def _answer_text(context: Context, draft: Draft | None, text: str, message: dict) -> None:
    lowered = text.lower()
    if _UNRECEIVED.search(text):
        if draft:
            _drop(context, draft)
        context.say("pending_not_receipt")
        return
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
    new = _new_draft(
        context, draft, message, source_text=text[:12000],
        **_facts_values(facts, context.today),
    )
    _ask_next(context, new, several=facts.several_amounts)


def _answer_voice(context: Context, draft: Draft | None, message: dict, settings: Settings | None) -> None:
    if settings is None:
        context.say("voice_failed")
        return
    audio = message.get("audio") or {}
    mime = str(audio.get("mime_type") or "audio/ogg").split(";")[0].lower()
    extension = {
        "audio/ogg": ".ogg", "audio/opus": ".ogg", "audio/mp4": ".m4a",
        "audio/mpeg": ".mp3", "audio/aac": ".aac", "audio/wav": ".wav",
        "audio/flac": ".flac",
    }.get(mime)
    if not extension:
        context.say("voice_failed")
        return
    try:
        data = context.sender.media(str(audio.get("id", "")))
        from app.services.local_asr import transcribe_audio

        result = asyncio.run(transcribe_audio(data, f"whatsapp-voice{extension}", settings))
    except Problem:
        context.say("voice_failed")
        return
    except (MediaProblem, RuntimeError, ValueError):
        context.say("voice_failed")
        return
    transcript = str(result.get("transcript", "")).strip()
    if not transcript:
        context.say("voice_failed")
        return
    context.sender.send(_text(context.wa_id, f"{context.text('transcript')}: {transcript[:800]}"))
    _answer_text(context, draft, transcript[:500], message)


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
    if action in {"save", "new"}:
        _try_save(context, draft)
    elif action == "settle":
        try:
            _try_settle(context, draft, UUID(value))
        except ValueError:
            context.say("nothing_open")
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
        "occurred_on": reading.paid_on,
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
            said.pop("occurred_on", None)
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
        open_matches = _matching_open_work(context, draft)
        if (
            draft.direction == "IN"
            and draft.category == "WORK_INCOME"
            and draft.customer_name
            and open_matches
        ):
            summary = _summary(context, draft) + "\n\n" + context.text(
                "open_balance_choice", person=draft.customer_name
            )
            if len(open_matches) == 1:
                work = open_matches[0]
                context.sender.send(_buttons(
                    wa_id,
                    summary,
                    [
                        (f"settle:{draft_id}:{work.work_event_id}", context.text("settle_open")),
                        (f"new:{draft_id}", context.text("new_work")),
                        (f"drop:{draft_id}", context.text("cancel")),
                    ],
                ))
            else:
                choices = [
                    (
                        f"settle:{draft_id}:{work.work_event_id}",
                        f"{rupees(work.outstanding_paise or 0)} · {work.description}"[:24],
                    )
                    for work in open_matches[:8]
                ]
                choices.extend([
                    (f"new:{draft_id}", context.text("new_work")),
                    (f"drop:{draft_id}", context.text("cancel")),
                ])
                context.sender.send(_list(wa_id, summary, context.text("choose"), choices))
            return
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


def _matching_open_work(context: Context, draft: Draft):
    if not draft.customer_name:
        return []
    return [
        item for item in stage1.list_receivables(context.connection, context.worker)
        if item.counterparty_name
        and item.counterparty_name.casefold() == draft.customer_name.casefold()
        and (item.outstanding_paise is None or item.outstanding_paise > 0)
    ]


def _try_settle(context: Context, draft: Draft, work_id: UUID) -> None:
    if (
        _next_step(draft) != "check"
        or draft.direction != "IN"
        or draft.category != "WORK_INCOME"
        or draft.amount_paise is None
        or draft.payment_method is None
    ):
        context.say("nothing_open")
        return
    if not any(item.work_event_id == work_id for item in _matching_open_work(context, draft)):
        context.say("nothing_open")
        return
    stable_id = lambda suffix: uuid5(draft.id, f"kanakku-whatsapp:settlement:{work_id}:{suffix}")
    paid_at = (
        datetime.combine(draft.occurred_on, time.min, tzinfo=INDIA).astimezone(UTC)
        if draft.occurred_on else None
    )
    envelope = CaptureEnvelope(
        client_request_id=stable_id("capture"),
        source_type="WHATSAPP",
        source_record_reference=draft.message_id,
        language=context.language,
        captured_at=draft.received_at,
        content_text=(draft.source_text or draft.description or "WhatsApp balance settlement")[:4000],
        raw_content_reference=f"whatsapp://message/{draft.message_id}"[:500],
        parsed_candidate={
            "amount_paise": draft.amount_paise,
            "payment_method": draft.payment_method,
            "customer_name": draft.customer_name,
            "target_work_event_id": str(work_id),
            "worker_confirmed": True,
            "confirmation_method": "WHATSAPP_SETTLEMENT_SELECTION",
        },
        unresolved_fields=[],
    )
    payment = PaymentInput(
        id=stable_id("payment"), amount_paise=draft.amount_paise,
        payment_method=draft.payment_method if draft.payment_method in {"CASH", "UPI", "BANK"} else "UNKNOWN",
        claim_kind="RECEIPT", financial_class="WORK_INCOME",
        reported_status="REPORTED_RECEIVED", paid_at=paid_at,
        reference=draft.read_reference,
    )
    try:
        result = stage1.add_payment_to_work(
            context.connection, draft.worker_id, work_id,
            WorkPaymentCreate(envelope=envelope, payment=payment, allocated_paise=draft.amount_paise),
        )
    except Problem as error:
        if error.code == "OVERPAYMENT_REVIEW":
            context.say("settlement_exceeds_balance")
            return
        raise
    legacy_id = result.legacy_transaction_ids[0] if result.legacy_transaction_ids else None
    legacy_id = legacy_id or _save_legacy_projection(
        context.connection, context.files_root, draft, None,
        datetime.now(UTC), "".join(secrets.choice(LETTERS) for _ in range(8)),
        direction="IN",
    )
    if draft.fingerprint and draft.file_name and draft.read_outcome:
        receipt = Receipt(
            fingerprint=draft.fingerprint, file_name=draft.file_name,
            read_amount_paise=draft.read_amount_paise, read_paid_on=draft.read_paid_on,
            read_reference=draft.read_reference, read_outcome=draft.read_outcome,
            added_at=datetime.now(UTC),
        )
        evidence = (context.files_root / str(draft.worker_id) / receipt.fingerprint).read_bytes()
        stage1.attach_evidence(
            context.connection, context.files_root, draft.worker_id, evidence,
            receipt.file_name, "PAYMENT_CLAIM", payment.id, 1,
            f"WhatsApp receipt OCR observation; amount={receipt.read_amount_paise}; reference={receipt.read_reference or 'unavailable'}; outcome={receipt.read_outcome}",
        )
        [legacy] = load_records(context.connection, draft.worker_id, [legacy_id])
        _merge(context.connection, draft.worker_id, legacy.model_copy(update={"receipt": receipt}))
        mark_changed(context.connection, draft.worker_id, legacy_id)
        files.save(context.connection, context.files_root, draft.worker_id, receipt.fingerprint, evidence)
    _update(context, draft, status="SAVED", transaction_id=legacy_id)
    public_id = context.connection.execute(
        "select public_id from transactions where worker_id = %s and id = %s",
        (draft.worker_id, legacy_id),
    ).fetchone()[0]
    context.sender.send(_text(context.wa_id, context.text("saved", id=public_id)))


def _try_save(context: Context, draft: Draft) -> None:
    if _next_step(draft) != "check":
        _ask_next(context, draft)
        return
    try:
        record_id = save_draft(context.connection, context.files_root, draft, language=context.language)
    except Problem as error:
        if error.code == "WHATSAPP_STREAM_REQUIRED":
            context.say("stream_required")
            return
        raise
    _update(context, draft, status="SAVED", transaction_id=record_id)
    public_id = context.connection.execute(
        "select public_id from transactions where worker_id = %s and id = %s",
        (draft.worker_id, record_id),
    ).fetchone()
    if public_id:
        context.sender.send(_text(context.wa_id, context.text("saved", id=public_id[0])))
    else:
        context.sender.send(_text(context.wa_id, context.text("saved_canonical")))


def save_draft(connection: Connection, files_root: Path, draft: Draft, *, language: str | None = None,
               income_stream_id: UUID | None = None, work_value_paise: int | None = None) -> UUID:
    """Commit a reviewed WhatsApp draft through the canonical Stage 1 services.

    A legacy transaction is retained only as the existing mobile sync projection; Stage 2 reads
    the canonical claim and outbox event. Non-work money is never turned into work income.
    The caller holds the worker lock and the surrounding webhook transaction.
    """
    now = datetime.now(UTC)
    now = now.replace(microsecond=now.microsecond // 1000 * 1000)
    code = "".join(secrets.choice(LETTERS) for _ in range(8))
    stable_id = lambda suffix: uuid5(draft.id, f"kanakku-whatsapp:{suffix}")
    happened_at = (
        datetime.combine(draft.occurred_on, time.min, tzinfo=INDIA).astimezone(UTC)
        if draft.occurred_on
        else None
    )
    envelope = CaptureEnvelope(
        client_request_id=stable_id("capture"),
        source_type="WHATSAPP",
        source_record_reference=draft.message_id,
        language=language,
        captured_at=draft.received_at,
        content_text=(draft.source_text or draft.description or "WhatsApp financial entry")[:4000],
        raw_content_reference=f"whatsapp://message/{draft.message_id}"[:500],
        parsed_candidate={
            "amount_paise": draft.amount_paise,
            "direction": draft.direction,
            "payment_method": draft.payment_method,
            "category": draft.category,
            "customer_name": draft.customer_name,
            "description": draft.description,
            "source_text": draft.source_text,
            "worker_confirmed": True,
            "confirmation_method": "WHATSAPP_SAVE_ACTION",
        },
        unresolved_fields=(["agreed_work_value"] if draft.direction == "IN" and
                           draft.category == "WORK_INCOME" and work_value_paise is None else []),
    )
    legacy_id: UUID | None = None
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
    if draft.direction == "IN" and draft.category == "WORK_INCOME":
        if draft.amount_paise is None or draft.payment_method is None:
            raise Problem(422, "WHATSAPP_DRAFT_INCOMPLETE", "Confirm an amount and payment method first.")
        streams = connection.execute(
            "select id, occupation_code from income_streams where worker_id = %s and archived_at is null order by created_at, id",
            (draft.worker_id,),
        ).fetchall()
        service_rows = connection.execute(
            """select id, income_stream_id, label, aliases from worker_services
               where worker_id = %s and income_stream_id = any(%s) order by id""",
            (draft.worker_id, [row[0] for row in streams]),
        ).fetchall() if streams else []
        matched_service, _match_kind = match_service(
            draft.description,
            [(row[0], row[2], row[3]) for row in service_rows],
        )
        hint = suggested_occupation(draft.description)
        matched_stream = next((row[1] for row in service_rows if row[0] == matched_service), None)
        if income_stream_id is not None:
            matched_stream = next((row[0] for row in streams if row[0] == income_stream_id), None)
            if matched_stream is None:
                raise Problem(404, "INCOME_STREAM_NOT_FOUND", "Choose one of your own income streams.")
        if matched_stream is None and hint:
            matching = [row[0] for row in streams if row[1] == hint]
            matched_stream = matching[0] if len(matching) == 1 else None
        if matched_stream is None and len(streams) == 1 and hint is None:
            matched_stream = streams[0][0]
        if matched_stream is None:
            raise Problem(422, "WHATSAPP_STREAM_REQUIRED", "Choose one matching income stream in the KANAKKU app before saving this WhatsApp entry.")
        service = next((row for row in service_rows if row[0] == matched_service and row[1] == matched_stream), None)
        line_id, payment_id = stable_id("work-line"), stable_id("payment")
        work_id = stable_id("work-event")
        line = WorkLineInput(
            id=line_id,
            service_id=service[0] if service else None,
            service_label=service[2] if service else (draft.description or "Reported work")[:120],
            agreed_amount_paise=work_value_paise,
            field_origin="EXPLICIT" if work_value_paise is not None else "EXTRACTED",
        )
        payment = PaymentInput(
            id=payment_id,
            amount_paise=draft.amount_paise,
            payment_method=draft.payment_method if draft.payment_method in {"CASH", "UPI", "BANK"} else "UNKNOWN",
            claim_kind="RECEIPT",
            financial_class="WORK_INCOME",
            reported_status="REPORTED_RECEIVED",
            paid_at=happened_at,
            reference=draft.read_reference,
        )
        result = stage1.create_work_capture(
            connection,
            draft.worker_id,
            WorkCaptureCreate(
                envelope=envelope,
                income_stream_id=matched_stream,
                work_event_id=work_id,
                counterparty=CounterpartyInput(display_name=draft.customer_name) if draft.customer_name else None,
                work_date=draft.occurred_on,
                completion_status="UNKNOWN",
                line_items=[line],
                payments=[payment],
                allocations=[AllocationInput(
                    id=stable_id("allocation"),
                    payment_claim_id=payment_id,
                    work_line_item_id=line_id,
                    allocated_paise=draft.amount_paise,
                )],
            ),
        )
        legacy_id = result.legacy_transaction_ids[0] if result.legacy_transaction_ids else None
        record_id = legacy_id or result.work_event_id
        if receipt:
            evidence = (files_root / str(draft.worker_id) / receipt.fingerprint).read_bytes()
            stage1.attach_evidence(
                connection, files_root, draft.worker_id, evidence, receipt.file_name,
                "PAYMENT_CLAIM", payment_id, 1,
                f"WhatsApp receipt OCR observation; amount={receipt.read_amount_paise}; reference={receipt.read_reference or 'unavailable'}; outcome={receipt.read_outcome}",
            )
            if legacy_id:
                [legacy] = load_records(connection, draft.worker_id, [legacy_id])
                _merge(connection, draft.worker_id, legacy.model_copy(update={"receipt": receipt}))
                mark_changed(connection, draft.worker_id, legacy_id)
                files.save(connection, files_root, draft.worker_id, receipt.fingerprint, evidence)
        if legacy_id:
            return legacy_id
        return _save_legacy_projection(
            connection, files_root, draft, receipt, now, code,
            direction="IN",
        )

    if draft.amount_paise is None or draft.direction not in {"IN", "OUT"}:
        raise Problem(422, "WHATSAPP_DRAFT_INCOMPLETE", "Confirm the money direction and amount first.")
    if draft.category in {"BUSINESS_EXPENSE", "HOUSEHOLD_EXPENSE"}:
        streams = connection.execute(
            "select id from income_streams where worker_id = %s and archived_at is null order by created_at, id",
            (draft.worker_id,),
        ).fetchall()
        stream_id = streams[0][0] if len(streams) == 1 else None
        result = stage1.create_expense(
            connection, draft.worker_id,
            ExpenseCaptureCreate(
                envelope=envelope,
                income_stream_id=stream_id,
                amount_paise=draft.amount_paise,
                category=draft.category,
                description=(draft.description or draft.category)[:120],
                paid_at=happened_at,
                payment_method=draft.payment_method if draft.payment_method in {"CASH", "UPI", "BANK"} else "UNKNOWN",
            ),
        )
        record_id = result.record_id
        legacy_direction = "OUT"
        evidence_target = "EXPENSE_CLAIM"
    else:
        movement_kind = {
            "LOAN_RECEIVED": "LOAN",
            "LOAN_REPAYMENT": "LOAN",
            "PERSONAL_TRANSFER": "PERSONAL_TRANSFER",
            "REIMBURSEMENT": "REFUND",
        }.get(draft.category or "", "UNKNOWN")
        result = stage1.create_movement(
            connection, draft.worker_id,
            MovementCaptureCreate(
                envelope=envelope,
                direction=draft.direction,
                amount_paise=draft.amount_paise,
                category=movement_kind,
                occurred_at=happened_at,
                description=draft.description,
            ),
        )
        record_id = result.record_id
        legacy_direction = draft.direction
        evidence_target = "MOVEMENT"

    if receipt:
        evidence = (files_root / str(draft.worker_id) / receipt.fingerprint).read_bytes()
        stage1.attach_evidence(
            connection, files_root, draft.worker_id, evidence, receipt.file_name,
            evidence_target, record_id, 1,
            f"WhatsApp receipt OCR observation; amount={receipt.read_amount_paise}; reference={receipt.read_reference or 'unavailable'}; outcome={receipt.read_outcome}",
        )

    return _save_legacy_projection(
        connection, files_root, draft, receipt, now, code,
        direction=legacy_direction,
    )


def _save_legacy_projection(
    connection: Connection,
    files_root: Path,
    draft: Draft,
    receipt: Receipt | None,
    now: datetime,
    code: str,
    *,
    direction: str,
) -> UUID:
    """Keep the existing phone timeline as a projection, never as the Stage 2 source."""
    legacy_id = uuid.uuid4()
    projection = Record(
        transaction=Transaction(
            id=legacy_id, public_id=f"KNK-{code[:4]}-{code[4:]}",
            direction=direction, source="WHATSAPP", recorded_at=now,
        ),
        versions=[Version(
            version=1, amount_paise=draft.amount_paise,
            occurred_on=draft.occurred_on or draft.received_at.astimezone(INDIA).date(),
            description=(draft.description or draft.category or "Money movement")[:120],
            payment_method=draft.payment_method if draft.payment_method in {"CASH", "UPI", "BANK"} else "OTHER",
            category=draft.category if draft.category in {one for values in KINDS.values() for one in values} else "OTHER_INCOME",
            customer_name=draft.customer_name, customer_phone=None, work_type=None, ordered_on=None,
            completed_on=None, repeat_customer=None, part_payment=draft.part_payment,
            notes="Timeline uses capture date; actual activity date was not supplied." if draft.occurred_on is None else None,
            cancelled=False, reason=None, created_at=now,
        )], acknowledgements=[], receipt=receipt, bill=None,
    )
    _merge(connection, draft.worker_id, projection)
    mark_changed(connection, draft.worker_id, legacy_id)
    if receipt:
        evidence = (files_root / str(draft.worker_id) / receipt.fingerprint).read_bytes()
        files.save(connection, files_root, draft.worker_id, receipt.fingerprint, evidence)
    return legacy_id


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
