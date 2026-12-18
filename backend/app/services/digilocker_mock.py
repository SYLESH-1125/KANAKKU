"""Local synthetic credential journey. This module never calls DigiLocker or API Setu."""
from __future__ import annotations

import hashlib
import hmac
import secrets
from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

from psycopg import Connection

from app.core.config import Settings
from app.core.errors import Problem

OTP = "123456"  # Shown only inside explicitly enabled local development mode.
ISSUER = "Ministry of Labour and Employment"
IDENTITIES = {
    "arun": {"name": "Arun Kumar", "mobile": "XXXXXX3210", "uan": "000000001234", "occupation": "Construction Worker", "state": "Tamil Nadu", "district": "Chennai", "registration_date": "2023-08-15", "status": "ACTIVE"},
    "lakshmi": {"name": "Lakshmi Devi", "mobile": "XXXXXX5678", "uan": "000000005678", "occupation": "Domestic Worker", "state": "Tamil Nadu", "district": "Madurai", "registration_date": "2022-05-12", "status": "ACTIVE"},
    "rajesh": {"name": "Rajesh Kumar", "mobile": "XXXXXX1122", "uan": None},
    "priya": {"name": "Priya Sharma", "mobile": "XXXXXX3344", "uan": "000000009999", "occupation": "Domestic Worker", "state": "Tamil Nadu", "status": "INACTIVE"},
    "suresh": {"name": "Suresh Babu", "mobile": "XXXXXX5566", "uan": "000000008888", "document_name": "Someone Else", "occupation": "Construction Worker", "state": "Tamil Nadu", "status": "ACTIVE"},
    "karthik": {"name": "Karthik Raj", "mobile": "XXXXXX7788", "uan": "000000007777", "unavailable": True},
    "timeout": {"name": "Demo Timeout", "mobile": "XXXXXX9900", "uan": "000000006666", "timeout": True},
}


class VerificationProvider:
    """Boundary for a future, separately authorized issuer integration."""

    def exchange_authorization_code(self, code: str) -> str:
        raise NotImplementedError

    def fetch_document(self, identity_key: str, access_token: str) -> dict | None:
        raise NotImplementedError


class MockDigiLockerProvider(VerificationProvider):
    def exchange_authorization_code(self, code: str) -> str:
        # The code is validated and consumed by the service first. Token never leaves this call.
        return secrets.token_urlsafe(32)

    def fetch_document(self, identity_key: str, access_token: str) -> dict | None:
        if not access_token:
            raise ValueError("Missing internal mock token")
        identity = IDENTITIES[identity_key]
        if identity.get("unavailable"):
            raise Problem(503, "MOCK_PROVIDER_UNAVAILABLE", "The demo provider is unavailable. Try again.")
        if identity.get("timeout"):
            raise Problem(504, "MOCK_PROVIDER_TIMEOUT", "The demo provider timed out. Try again.")
        if not identity.get("uan"):
            return None
        return {
            "document_type": "ESHRAM_CARD", "issuer": ISSUER,
            "name": identity.get("document_name", identity["name"]),
            "uan": identity["uan"], "occupation": identity["occupation"],
            "state": identity["state"], "status": identity["status"],
            "registration_date": identity.get("registration_date"),
        }


class RealDigiLockerProvider(VerificationProvider):
    """Deliberately unavailable until an authorized contract and documentation exist."""

    def exchange_authorization_code(self, code: str) -> str:
        raise RuntimeError("Authorized DigiLocker integration is not configured")

    def fetch_document(self, identity_key: str, access_token: str) -> dict | None:
        raise RuntimeError("Authorized DigiLocker integration is not configured")


def require_mock(settings: Settings) -> None:
    if not settings.digilocker_demo_ready:
        raise Problem(404, "MOCK_DISABLED", "The simulated verification is unavailable.")
    if not settings.secret:
        raise Problem(503, "MOCK_SECRET_REQUIRED", "Set a persistent local KANAKKU_SECRET before using the simulation.")


def digest(settings: Settings, value: str) -> bytes:
    return hmac.new(settings.secret_key, value.encode(), hashlib.sha256).digest()


def _session(db: Connection, worker: UUID, session_id: UUID, *, lock: bool = False):
    row = db.execute(
        "select id, worker_id, state_hash, identity_key, status, otp_sent_at, otp_expires_at, otp_attempts, otp_sends, consent_at, code_hash, code_expires_at, code_used_at, expires_at from digilocker_mock_sessions where id=%s and worker_id=%s" + (" for update" if lock else ""),
        (session_id, worker),
    ).fetchone()
    if not row:
        raise Problem(404, "SESSION_NOT_FOUND", "Verification session not found.")
    if row[13] <= datetime.now(UTC) or row[4] == "EXPIRED":
        db.execute("update digilocker_mock_sessions set status='EXPIRED',updated_at=now() where id=%s and status not in ('VERIFIED','FAILED','DENIED','CANCELLED')", (session_id,))
        raise Problem(410, "SESSION_EXPIRED", "Start verification again.")
    if row[4] in {"CANCELLED", "DENIED"}:
        raise Problem(409, "SESSION_CLOSED", "Start verification again.")
    return row


def initiate(db: Connection, worker: UUID, settings: Settings) -> dict:
    require_mock(settings)
    session_id, state = uuid4(), secrets.token_urlsafe(32)
    expires_at = datetime.now(UTC) + timedelta(seconds=settings.digilocker_session_ttl)
    db.execute(
        "insert into digilocker_mock_sessions(id,worker_id,state_hash,status,expires_at) values (%s,%s,%s,'INITIATED',%s)",
        (session_id, worker, digest(settings, state), expires_at),
    )
    return {"sessionId": str(session_id), "state": state, "authorizationPath": "/digilocker/mock", "expiresAt": expires_at.isoformat(), "isMock": True}


def send_otp(db: Connection, worker: UUID, settings: Settings, session_id: UUID, identity_key: str) -> dict:
    require_mock(settings)
    if identity_key not in IDENTITIES:
        raise Problem(422, "UNKNOWN_DEMO_IDENTITY", "Choose a demo identity.")
    with db.transaction():
        row = _session(db, worker, session_id, lock=True)
        if row[4] not in {"INITIATED", "OTP_SENT"} or (row[3] and row[3] != identity_key):
            raise Problem(409, "SESSION_STATE", "Start a new verification for another identity.")
        if row[8] >= 3:
            raise Problem(429, "OTP_LIMIT", "Too many demo OTP requests. Start again later.")
        if row[5] and (datetime.now(UTC) - row[5]).total_seconds() < 30:
            raise Problem(429, "OTP_WAIT", "Wait before requesting another demo OTP.")
        db.execute("update digilocker_mock_sessions set identity_key=%s,status='OTP_SENT',otp_sent_at=now(),otp_expires_at=now()+interval '3 minutes',otp_attempts=0,otp_sends=otp_sends+1,updated_at=now() where id=%s", (identity_key, session_id))
    return {"expiresInSeconds": 180, "resendAfterSeconds": 30, "maskedMobile": IDENTITIES[identity_key]["mobile"], "demoOtp": OTP}


def verify_otp(db: Connection, worker: UUID, settings: Settings, session_id: UUID, otp: str) -> dict:
    require_mock(settings)
    invalid = False
    with db.transaction():
        row = _session(db, worker, session_id, lock=True)
        if row[4] != "OTP_SENT":
            raise Problem(409, "SESSION_STATE", "Request a demo OTP first.")
        if row[6] <= datetime.now(UTC):
            raise Problem(410, "OTP_EXPIRED", "Request a new demo OTP.")
        if row[7] >= 5:
            raise Problem(429, "OTP_ATTEMPTS", "Too many incorrect attempts.")
        if not hmac.compare_digest(otp, OTP):
            db.execute("update digilocker_mock_sessions set otp_attempts=otp_attempts+1,updated_at=now() where id=%s", (session_id,))
            invalid = True
        else:
            db.execute("update digilocker_mock_sessions set status='AUTHENTICATED',authenticated_at=now(),updated_at=now() where id=%s", (session_id,))
    if invalid:
        raise Problem(422, "OTP_INVALID", "Incorrect demo OTP.")
    return {"authenticated": True, "isMock": True}


def consent(db: Connection, worker: UUID, settings: Settings, session_id: UUID, state: str, allow: bool) -> dict:
    require_mock(settings)
    with db.transaction():
        row = _session(db, worker, session_id, lock=True)
        if row[4] != "AUTHENTICATED":
            raise Problem(409, "SESSION_STATE", "Authenticate before giving consent.")
        if not hmac.compare_digest(row[2], digest(settings, state)):
            raise Problem(400, "STATE_INVALID", "Verification state does not match.")
        if not allow:
            db.execute("update digilocker_mock_sessions set status='DENIED',updated_at=now() where id=%s", (session_id,))
            return {"status": "DENIED", "isMock": True}
        code = secrets.token_urlsafe(32)
        db.execute("update digilocker_mock_sessions set status='CONSENTED',consent_at=now(),code_hash=%s,code_expires_at=now()+interval '2 minutes',updated_at=now() where id=%s", (digest(settings, code), session_id))
    return {"status": "CONSENTED", "code": code, "state": state, "callbackPath": "/digilocker/callback", "isMock": True}


def callback(db: Connection, worker: UUID, settings: Settings, session_id: UUID, state: str, code: str) -> dict:
    require_mock(settings)
    provider = MockDigiLockerProvider()
    unavailable = False
    with db.transaction():
        row = _session(db, worker, session_id, lock=True)
        if row[4] != "CONSENTED" or row[12] is not None:
            raise Problem(409, "CODE_REPLAY", "This authorization code has already been used.")
        if not hmac.compare_digest(row[2], digest(settings, state)):
            raise Problem(400, "STATE_INVALID", "Verification state does not match.")
        if row[11] <= datetime.now(UTC):
            raise Problem(410, "CODE_EXPIRED", "Start verification again.")
        if not row[10] or not hmac.compare_digest(row[10], digest(settings, code)):
            raise Problem(400, "CODE_INVALID", "Authorization code is invalid.")
        db.execute("update digilocker_mock_sessions set code_used_at=now(),updated_at=now() where id=%s", (session_id,))
        token = provider.exchange_authorization_code(code)
        try:
            doc = provider.fetch_document(row[3], token)
        except Problem as error:
            provider_reason = "PROVIDER_TIMEOUT" if error.code == "MOCK_PROVIDER_TIMEOUT" else "PROVIDER_UNAVAILABLE"
            db.execute("update digilocker_mock_sessions set status='FAILED',failure_reason=%s,updated_at=now() where id=%s", (provider_reason, session_id))
            doc = None
            unavailable = True
        if unavailable:
            reason = provider_reason
        else:
            reason = None
        expected = IDENTITIES[row[3]]
        if unavailable:
            pass
        elif not doc:
            reason = "DOCUMENT_NOT_FOUND"
        elif doc.get("document_type") != "ESHRAM_CARD" or doc.get("issuer") != ISSUER:
            reason = "DOCUMENT_INVALID"
        elif not isinstance(doc.get("uan"), str) or len(doc["uan"]) != 12 or not doc["uan"].isdigit():
            reason = "UAN_INVALID"
        elif doc.get("status") != "ACTIVE":
            reason = "DOCUMENT_INACTIVE"
        elif doc.get("name") != expected["name"] or doc.get("uan") != expected["uan"]:
            reason = "IDENTITY_MISMATCH"
        fingerprint = digest(settings, "eshram:" + doc["uan"]) if doc and reason is None else None
        if fingerprint:
            db.execute("select pg_advisory_xact_lock(hashtext(%s))", (fingerprint.hex(),))
            existing = db.execute("select worker_id from digilocker_mock_verifications where uan_fingerprint=%s", (fingerprint,)).fetchone()
            if existing and existing[0] != worker:
                reason = "UAN_ALREADY_LINKED"
            elif existing:
                fingerprint = None  # The original same-worker link retains the unique fingerprint.
        status = "FAILED" if reason else "VERIFIED_DEMO"
        reference = "DEMO-" + uuid4().hex.upper()[:16]
        verification_id = uuid4()
        db.execute("insert into digilocker_mock_verifications(id,worker_id,session_id,status,reference_id,masked_uan,uan_fingerprint,verified_name,occupation,state,document_type,consent_granted_at,verified_at,failure_reason) values (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,'ESHRAM_CARD',%s,%s,%s)", (verification_id,worker,session_id,status,reference, "XXXX XXXX " + doc["uan"][-4:] if doc and reason is None else None,fingerprint if reason is None else None,doc["name"] if doc and reason is None else None,doc["occupation"] if doc and reason is None else None,doc["state"] if doc and reason is None else None,row[9],datetime.now(UTC) if reason is None else None,reason))
        db.execute("update digilocker_mock_sessions set status=%s,failure_reason=%s,updated_at=now() where id=%s", ("FAILED" if reason else "VERIFIED",reason,session_id))
    return status_for_worker(db, worker)


def status_for_worker(db: Connection, worker: UUID) -> dict:
    row = db.execute("select status,reference_id,masked_uan,verified_name,occupation,state,verified_at,failure_reason from digilocker_mock_verifications where worker_id=%s order by created_at desc limit 1", (worker,)).fetchone()
    pending = db.execute("select status,expires_at from digilocker_mock_sessions where worker_id=%s order by created_at desc limit 1", (worker,)).fetchone()
    if pending and pending[0] not in {"VERIFIED", "FAILED", "DENIED", "CANCELLED"} and pending[1] > datetime.now(UTC):
        return {"status": "PENDING", "isMock": True}
    if not row:
        return {"status": "EXPIRED" if pending and pending[1] <= datetime.now(UTC) else "NOT_VERIFIED", "isMock": True}
    return {"status": row[0], "referenceId": row[1], "maskedUan": row[2], "fullName": row[3], "occupation": row[4], "state": row[5], "verifiedAt": row[6].isoformat() if row[6] else None, "failureReason": row[7], "method": "DigiLocker Simulation", "isMock": True}


def cancel(db: Connection, worker: UUID, settings: Settings, session_id: UUID) -> dict:
    require_mock(settings)
    with db.transaction():
        row = _session(db, worker, session_id, lock=True)
        if row[4] in {"VERIFIED", "FAILED"}:
            raise Problem(409, "SESSION_CLOSED", "This verification is complete.")
        db.execute("update digilocker_mock_sessions set status='CANCELLED',updated_at=now() where id=%s", (session_id,))
    return {"status": "CANCELLED", "isMock": True}
