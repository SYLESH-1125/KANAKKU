import hashlib
import hmac
import secrets
from collections.abc import Callable
from datetime import timedelta
from uuid import UUID

from psycopg import Connection

from app.core.errors import Problem
from app.schemas.account import NOTICE_VERSION

CODE_LIFE = timedelta(minutes=5)
CODE_ATTEMPTS = 5
CODE_WAIT = timedelta(seconds=30)
CODES_PER_HOUR = 5
CODES_PER_CLIENT_PER_HOUR = 30
SESSION_LIFE = timedelta(days=90)

# The connection in these functions must commit even when a Problem is raised, so a wrong guess is
# always counted. Each function therefore returns its answer and raises only after its own commit.


def _keyed(key: bytes, *parts: str) -> bytes:
    return hmac.new(key, "\n".join(parts).encode(), hashlib.sha256).digest()


def hash_token(token: str) -> bytes:
    # Tokens are long and random, so a plain hash cannot be guessed back.
    return hashlib.sha256(token.encode()).digest()


def create_code(connection: Connection, key: bytes, phone: str, client: str) -> tuple[UUID, str]:
    client_hash = _keyed(key, "client", client)
    with connection.transaction():
        # One at a time for each phone, so two quick requests cannot both pass the limits.
        connection.execute("select pg_advisory_xact_lock(hashtext(%s))", (phone,))
        connection.execute("delete from login_codes where created_at < now() - interval '1 day'")
        recent, in_hour = connection.execute(
            """select count(*) filter (where created_at > now() - %s),
                      count(*) filter (where created_at > now() - interval '1 hour')
               from login_codes where phone = %s""",
            (CODE_WAIT, phone),
        ).fetchone()
        (by_client,) = connection.execute(
            """select count(*) from login_codes
               where client_hash = %s and created_at > now() - interval '1 hour'""",
            (client_hash,),
        ).fetchone()
        if recent:
            raise Problem(429, "CODE_TOO_SOON", "Wait 30 seconds before asking for another code.")
        if in_hour >= CODES_PER_HOUR or by_client >= CODES_PER_CLIENT_PER_HOUR:
            raise Problem(429, "TOO_MANY_CODES", "Too many codes. Try again in an hour.")
        code = f"{secrets.randbelow(1_000_000):06}"
        (challenge,) = connection.execute(
            """insert into login_codes (phone, client_hash, code_hash, expires_at)
               values (%s, %s, %s, now() + %s) returning id""",
            (phone, client_hash, _keyed(key, "code", phone, code), CODE_LIFE),
        ).fetchone()
    return challenge, code


def check_code(
    connection: Connection,
    key: bytes,
    challenge: UUID,
    code: str,
    outside: Callable[[str, str], bool] | None = None,
) -> tuple[UUID, str, str, bool]:
    """Returns the worker, their phone, a new session token, and whether the account is new.

    With `outside`, another service sent the code and says whether it is right; the attempt is
    still counted here first."""
    with connection.transaction():
        # Counting the attempt and reading the code are one step, so guesses cannot race.
        row = connection.execute(
            """update login_codes set attempts = attempts + 1
               where id = %s and used_at is null and expires_at > now() and attempts < %s
               returning phone, code_hash""",
            (challenge, CODE_ATTEMPTS),
        ).fetchone()
    if row is None:
        raise Problem(400, "CODE_EXPIRED", "This code no longer works. Ask for a new one.")
    phone, expected = row
    if outside is not None:
        right = outside(phone, code)
    else:
        right = hmac.compare_digest(expected, _keyed(key, "code", phone, code))
    if not right:
        raise Problem(400, "WRONG_CODE", "That code is not right.")

    token = secrets.token_urlsafe(32)
    with connection.transaction():
        used = connection.execute(
            "update login_codes set used_at = now() where id = %s and used_at is null returning id",
            (challenge,),
        ).fetchone()
        if used is None:
            raise Problem(400, "CODE_EXPIRED", "This code no longer works. Ask for a new one.")
        new = connection.execute(
            "insert into workers (phone) values (%s) on conflict (phone) do nothing returning id",
            (phone,),
        ).fetchone()
        (worker,) = (
            new
            or connection.execute("select id from workers where phone = %s", (phone,)).fetchone()
        )
        connection.execute(
            "insert into consents (worker_id, purpose, notice_version) values (%s, %s, %s)",
            (worker, "KEEP_RECORDS", NOTICE_VERSION),
        )
        connection.execute("delete from sessions where expires_at < now()")
        connection.execute(
            """insert into sessions (token_hash, worker_id, expires_at)
               values (%s, %s, now() + %s)""",
            (hash_token(token), worker, SESSION_LIFE),
        )
    return worker, phone, token, new is not None


def find_worker(connection: Connection, token: str) -> UUID | None:
    row = connection.execute(
        """select worker_id, last_used_at < now() - interval '1 day' from sessions
           where token_hash = %s and expires_at > now()""",
        (hash_token(token),),
    ).fetchone()
    if row is None:
        return None
    worker, stale = row
    if stale:
        # Someone who uses the app stays signed in. Written at most once a day.
        connection.execute(
            """update sessions set last_used_at = now(), expires_at = now() + %s
               where token_hash = %s""",
            (SESSION_LIFE, hash_token(token)),
        )
    return worker


def end_session(connection: Connection, token: str) -> None:
    connection.execute("delete from sessions where token_hash = %s", (hash_token(token),))
