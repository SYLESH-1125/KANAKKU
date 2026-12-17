"""Links a worker sends so that a customer can answer from their own phone. Each works once."""

import hashlib
import hmac
import re
import secrets
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from uuid import UUID

from psycopg import Connection
from psycopg.rows import class_row

from app.core.errors import Problem
from app.services.auth import hash_token
from app.services.sync import agrees, lock_worker, mark_changed

LIFE = timedelta(days=3)
LINKS_PER_DAY = 50


def create(
    connection: Connection, worker: UUID, transaction: UUID, language: str
) -> tuple[str, datetime]:
    token = secrets.token_urlsafe(24)
    with connection.transaction():
        lock_worker(connection, worker)
        record = connection.execute(
            """select v.version, v.cancelled, t.direction from transactions t
               join transaction_versions v on v.worker_id = t.worker_id and v.transaction_id = t.id
               where t.worker_id = %s and t.id = %s order by v.version desc limit 1""",
            (worker, transaction),
        ).fetchone()
        if record is None:
            raise Problem(404, "NOT_FOUND", "This record has not been sent to the server yet.")
        version, cancelled, direction = record
        if cancelled or direction != "IN":
            raise Problem(409, "NOT_INCOME", "Only counted income has a customer to ask.")
        (today,) = connection.execute(
            """select count(*) from customer_links
               where worker_id = %s and created_at > now() - interval '1 day'""",
            (worker,),
        ).fetchone()
        if today >= LINKS_PER_DAY:
            raise Problem(429, "TOO_MANY_LINKS", "Too many links today.")
        # A new link replaces the earlier ones for the same record.
        connection.execute(
            """update customer_links set expires_at = now()
               where worker_id = %s and transaction_id = %s and answered_at is null""",
            (worker, transaction),
        )
        (expires,) = connection.execute(
            """insert into customer_links
                 (token_hash, worker_id, transaction_id, version, language, expires_at)
               values (%s, %s, %s, %s, %s, now() + %s) returning expires_at""",
            (hash_token(token), worker, transaction, version, language, LIFE),
        ).fetchone()
    return token, expires


@dataclass
class Asked:
    """What a link shows: one record, as it was when the link was made."""

    worker_id: UUID
    transaction_id: UUID
    version: int
    language: str
    worker_name: str
    amount_paise: int
    occurred_on: date
    description: str
    customer_name: str | None
    worker_phone: str


def find(connection: Connection, token: str) -> Asked | None:
    """None when it was answered, is too old, or the record has changed since."""
    with connection.cursor(row_factory=class_row(Asked)) as rows:
        return rows.execute(
            """select l.worker_id, l.transaction_id, l.version, l.language,
                 coalesce(w.profile ->> 'name', '') as worker_name,
                 v.amount_paise, v.occurred_on, v.description, v.customer_name,
                 w.phone as worker_phone
               from customer_links l
               join workers w on w.id = l.worker_id
               join transaction_versions v on v.worker_id = l.worker_id
                 and v.transaction_id = l.transaction_id and v.version = l.version
               where l.token_hash = %s and l.answered_at is null and l.expires_at > now()
                 and not v.cancelled
                 and not exists (
                   select 1 from transaction_versions newer
                   where newer.worker_id = l.worker_id
                     and newer.transaction_id = l.transaction_id and newer.version > l.version
                 )""",
            (hash_token(token),),
        ).fetchone()


def language_of(connection: Connection, token: str) -> str:
    """So that an ended link still explains itself in the customer's language."""
    row = connection.execute(
        "select language from customer_links where token_hash = %s", (hash_token(token),)
    ).fetchone()
    return row[0] if row else "en"


def answer(
    connection: Connection,
    token: str,
    *,
    done: bool,
    right: bool,
    paid: bool,
    paid_paise: int,
    confirmer: str | None = None,
    device: str | None = None,
) -> bool:
    """False when the link no longer works."""
    asked = find(connection, token)
    if asked is None:
        return False
    with connection.transaction():
        lock_worker(connection, asked.worker_id)
        # Checked again now that nothing else can change this worker's records.
        if find(connection, token) is None:
            return False
        connection.execute(
            "update customer_links set answered_at = now() where token_hash = %s",
            (hash_token(token),),
        )
        agreed = agrees(done, right, paid, paid_paise, asked.amount_paise)
        now = datetime.now(UTC)
        connection.execute(
            """insert into acknowledgements (worker_id, transaction_id, version, method, outcome,
                 language, work_done, amount_right, paid, paid_paise, answered_at,
                 confirmer, device)
               values (%s, %s, %s, 'CUSTOMER_LINK', %s, %s, %s, %s, %s, %s, %s, %s, %s)""",
            (
                asked.worker_id,
                asked.transaction_id,
                asked.version,
                "AGREED" if agreed else "DISAGREED",
                asked.language,
                done,
                right,
                paid,
                paid_paise,
                now.replace(microsecond=now.microsecond // 1000 * 1000),
                confirmer,
                device,
            ),
        )
        mark_changed(connection, asked.worker_id, asked.transaction_id)
    return True


def read_phone(text: str) -> str | None:
    """An Indian mobile number as +91 and ten digits, or None."""
    digits = re.sub(r"[\s()-]", "", text)
    digits = re.sub(r"^(?:\+?91|0)(?=\d{10}$)", "", digits)
    return f"+91{digits}" if re.fullmatch(r"[6-9]\d{9}", digits) else None


def code_for(key: bytes, worker: UUID, kind: str, value: str) -> str:
    """A short code that stands for a number or a device, for one worker only."""
    return hmac.new(key, f"{kind}\n{worker}\n{value}".encode(), hashlib.sha256).hexdigest()[:16]


_AMOUNT = re.compile(r"(\d{1,8})(?:\.(\d{1,2}))?")


def read_amount(text: str) -> int | None:
    """Paise from what a customer typed, or None if it is not clearly an amount."""
    match = _AMOUNT.fullmatch(re.sub(r"[₹,\s]", "", text))
    if not match:
        return None
    paise = int(match[1]) * 100 + int((match[2] or "").ljust(2, "0") or 0)
    return paise if 0 < paise <= 1_00_00_000 * 100 else None
