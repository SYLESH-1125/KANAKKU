"""Scoped customer confirmations for Stage 1 claims.

Responses are stored as separate declarations and never update the worker's original claim.
"""

import hashlib
import secrets
from datetime import UTC, datetime, timedelta
from html import escape
from uuid import UUID, uuid4

from psycopg import Connection
from psycopg.types.json import Jsonb

from app.core.errors import Problem
from app.schemas.confirmation import (
    ConfirmationLink,
    ConfirmationResponseCreate,
    ConfirmationStatus,
    PublicConfirmation,
)

LIFETIME = timedelta(days=3)
MAX_LINKS_PER_DAY = 30


def _hash(token: str) -> bytes:
    return hashlib.sha256(token.encode()).digest()


def create_link(
    connection: Connection, worker: UUID, work_id: UUID, language: str,
    payment_id: UUID | None = None, replace_pending: bool = False,
) -> tuple[ConfirmationLink, str]:
    token = secrets.token_urlsafe(32)
    request_id = uuid4()
    with connection.transaction():
        work = connection.execute(
            """select version from work_events where worker_id = %s and id = %s""",
            (worker, work_id),
        ).fetchone()
        if work is None:
            raise Problem(404, "WORK_NOT_FOUND", "Work claim not found.")
        target_type, target_id, version = "WORK_EVENT", work_id, work[0]
        if payment_id is not None:
            payment = connection.execute(
                """select p.version from payment_claims p join allocation_claims a
                     on a.worker_id=p.worker_id and a.payment_claim_id=p.id
                   where p.worker_id=%s and p.id=%s and a.work_event_id=%s
                     and p.reported_status='REPORTED_RECEIVED'""",
                (worker, payment_id, work_id),
            ).fetchone()
            if payment is None:
                raise Problem(404, "PAYMENT_NOT_FOUND", "Payment claim is not allocated to this work.")
            allocated_works = connection.execute(
                "select count(distinct work_event_id) from allocation_claims where worker_id=%s and payment_claim_id=%s",
                (worker, payment_id),
            ).fetchone()[0]
            if allocated_works != 1:
                raise Problem(409, "PAYMENT_LINK_SCOPE", "Use a work acknowledgment for a payment shared across jobs.")
            target_type, target_id, version = "PAYMENT_CLAIM", payment_id, payment[0]
        # Serialize requests for this exact scope so two taps cannot create two live URLs.
        connection.execute("select pg_advisory_xact_lock(hashtextextended(%s, 0))",
                           (f"confirmation:{worker}:{target_type}:{target_id}",))
        completed = connection.execute(
            """select 1 from confirmation_requests r join confirmation_responses answer
                 on answer.worker_id=r.worker_id and answer.request_id=r.id
                where r.worker_id=%s and r.target_type=%s and r.target_id=%s
                  and r.claim_version=%s limit 1""",
            (worker, target_type, target_id, version),
        ).fetchone()
        if completed:
            raise Problem(409, "CONFIRMATION_ALREADY_RESPONDED",
                          "The customer has already responded to this version.")
        active = connection.execute(
            """select id from confirmation_requests where worker_id=%s and target_type=%s
                 and target_id=%s and answered_at is null and expires_at>now()
               order by created_at desc limit 1""",
            (worker, target_type, target_id),
        ).fetchone()
        if active and not replace_pending:
            raise Problem(409, "CONFIRMATION_PENDING", "A customer request is already waiting for a response.")
        (count,) = connection.execute(
            """select count(*) from confirmation_requests
               where worker_id = %s and created_at > now() - interval '1 day'""",
            (worker,),
        ).fetchone()
        if count >= MAX_LINKS_PER_DAY:
            raise Problem(429, "TOO_MANY_CONFIRMATION_LINKS", "Try again later.")
        if active:
            connection.execute(
                """update confirmation_requests set expires_at = now()
                   where worker_id = %s and target_type = %s and target_id = %s
                     and answered_at is null and expires_at > now()""",
                (worker, target_type, target_id),
            )
        (expires,) = connection.execute(
            """insert into confirmation_requests
                 (worker_id, id, token_hash, target_type, target_id, claim_version, language, expires_at)
               values (%s, %s, %s, %s, %s, %s, %s, now() + %s)
               returning expires_at""",
            (worker, request_id, _hash(token), target_type, target_id, version, language, LIFETIME),
        ).fetchone()
    return ConfirmationLink(request_id=request_id, path=f"/c/claim/{token}", expires_at=expires), token


def _record(connection: Connection, token: str):
    target = connection.execute(
        "select target_type from confirmation_requests where token_hash=%s", (_hash(token),)
    ).fetchone()
    if target and target[0] == "PAYMENT_CLAIM":
        return connection.execute(
            """select r.worker_id,r.id,r.target_id,r.claim_version,r.language,
                      coalesce(w.profile->>'name','A KANAKKU worker'),
                      'Reported ' || p.payment_method || ' payment',
                      null::bigint,p.amount_paise,r.expires_at,r.target_type
                 from confirmation_requests r
                 join workers w on w.id=r.worker_id
                 join payment_claims p on p.worker_id=r.worker_id and p.id=r.target_id
                where r.token_hash=%s and r.target_type='PAYMENT_CLAIM'
                  and r.answered_at is null and r.expires_at>now()
                  and p.version=r.claim_version and p.reported_status='REPORTED_RECEIVED'""",
            (_hash(token),),
        ).fetchone()
    return connection.execute(
        """select r.worker_id, r.id, r.target_id, r.claim_version, r.language,
                  coalesce(w.profile ->> 'name', 'A KANAKKU worker') as worker_name,
                  coalesce(string_agg(distinct l.description, ', ' order by l.description), 'work') as description,
                  case when count(l.id) filter (where l.agreed_amount_paise is null) > 0
                       then null else sum(l.agreed_amount_paise) end as agreed,
                  coalesce((select sum(a.allocated_paise) from allocation_claims a
                    join payment_claims p on p.worker_id = a.worker_id and p.id = a.payment_claim_id
                    where a.worker_id = r.worker_id and a.work_event_id = r.target_id
                      and p.reported_status = 'REPORTED_RECEIVED'), 0) as received,
                  r.expires_at,r.target_type
           from confirmation_requests r join workers w on w.id = r.worker_id
           left join work_line_items l on l.worker_id = r.worker_id and l.work_event_id = r.target_id
           where r.token_hash = %s and r.target_type = 'WORK_EVENT'
             and r.answered_at is null and r.expires_at > now()
             and not exists (select 1 from claim_revisions cr where cr.worker_id = r.worker_id
               and cr.target_type = 'WORK_EVENT' and cr.target_id = r.target_id
               and cr.version > r.claim_version)
           group by r.worker_id, r.id, r.target_id, r.claim_version, r.language,
                    w.profile, r.expires_at""",
        (_hash(token),),
    ).fetchone()


def public_claim(connection: Connection, token: str) -> PublicConfirmation | None:
    row = _record(connection, token)
    if row is None:
        return None
    _, _, _, _, language, name, description, agreed, received, _, _ = row
    return PublicConfirmation(
        worker_name=name,
        work_description=description,
        agreed_amount_paise=agreed,
        reported_received_paise=received,
        outstanding_paise=max(agreed - received, 0) if agreed is not None else None,
        language=language,
    )


def answer(
    connection: Connection, token: str, body: ConfirmationResponseCreate
) -> bool:
    with connection.transaction():
        row = _record(connection, token)
        if row is None:
            return False
        worker, request_id, target_id, version, _, _, _, _, _, _, target_type = row
        work_id = target_id
        if target_type == "PAYMENT_CLAIM":
            allocation = connection.execute(
                """select distinct work_event_id from allocation_claims
                   where worker_id=%s and payment_claim_id=%s""", (worker, target_id)
            ).fetchall()
            if len(allocation) != 1:
                return False
            work_id = allocation[0][0]
        answer_id = uuid4()
        connection.execute(
            "update confirmation_requests set answered_at = now() where worker_id = %s and id = %s",
            (worker, request_id),
        )
        connection.execute(
            """insert into confirmation_responses
                 (worker_id, id, request_id, response, answers)
               values (%s, %s, %s, %s, %s)""",
            (worker, answer_id, request_id, body.response, Jsonb({"note": body.note, "claimVersion": version})),
        )
        payload = {
            "workerId": str(worker),
            "targetType": target_type,
            "targetId": str(target_id),
            "workEventId": str(work_id),
            "claimVersion": version,
            "responseId": str(answer_id),
            "response": body.response,
        }
        connection.execute(
            """insert into stage2_outbox_events
                 (event_id, worker_id, event_type, aggregate_type, aggregate_id, payload)
               values (%s, %s, 'counterparty.responded', 'WORK_EVENT', %s, %s)""",
            (uuid4(), worker, work_id, Jsonb(payload)),
        )
    return True


def worker_status(connection: Connection, worker: UUID, work_id: UUID,
                  payment_id: UUID | None = None) -> ConfirmationStatus:
    if connection.execute(
        "select 1 from work_events where worker_id = %s and id = %s", (worker, work_id)
    ).fetchone() is None:
        raise Problem(404, "WORK_NOT_FOUND", "Work claim not found.")
    target_type, target_id = ("PAYMENT_CLAIM", payment_id) if payment_id else ("WORK_EVENT", work_id)
    if payment_id and connection.execute(
        """select 1 from allocation_claims where worker_id=%s and work_event_id=%s
             and payment_claim_id=%s""", (worker, work_id, payment_id),
    ).fetchone() is None:
        raise Problem(404, "PAYMENT_NOT_FOUND", "Payment is not part of this work.")
    row = connection.execute(
        """select r.answered_at, r.expires_at, response.response, response.answered_at
           from confirmation_requests r left join confirmation_responses response
             on response.worker_id = r.worker_id and response.request_id = r.id
           where r.worker_id = %s and r.target_type = %s and r.target_id = %s
           order by r.created_at desc limit 1""",
        (worker, target_type, target_id),
    ).fetchone()
    if row is None:
        return ConfirmationStatus(status="NOT_REQUESTED")
    answered_at, expires_at, response, response_at = row
    if response is not None:
        return ConfirmationStatus(status="RESPONDED", response=response, responded_at=response_at,
                                  expires_at=expires_at)
    if answered_at is None and expires_at > datetime.now(UTC):
        return ConfirmationStatus(status="AWAITING_RESPONSE", expires_at=expires_at)
    return ConfirmationStatus(status="EXPIRED", expires_at=expires_at)


LABELS = {
    "en": {"title": "Confirm a work record", "from": "{name} asks you to respond to this record.",
           "work": "Work", "agreed": "Agreed amount", "received": "Reported received", "note": "Optional note",
           "confirm": "The details look right", "dispute": "Some details are wrong", "unpaid": "I have not paid",
           "incomplete": "The work is not complete", "send": "Send response", "thanks": "Response recorded.",
           "gone": "This link has expired or was already answered."},
    "ta": {"title": "வேலை விவரத்தை உறுதிப்படுத்துங்கள்", "from": "{name} இந்த பதிவிற்கு பதிலளிக்கக் கேட்கிறார்.",
           "work": "வேலை", "agreed": "ஒப்புக்கொண்ட தொகை", "received": "பதிவான வரவு", "note": "விருப்பக் குறிப்பு",
           "confirm": "விவரங்கள் சரியாக உள்ளன", "dispute": "சில விவரங்கள் தவறு", "unpaid": "நான் பணம் செலுத்தவில்லை",
           "incomplete": "வேலை இன்னும் முடியவில்லை", "send": "பதிலை அனுப்பு", "thanks": "பதில் பதிவு செய்யப்பட்டது.",
           "gone": "இந்த இணைப்பு காலாவதியானது அல்லது ஏற்கெனவே பதிலளிக்கப்பட்டது."},
    "hi": {"title": "काम का रिकॉर्ड जाँचें", "from": "{name} आपसे इस रिकॉर्ड पर जवाब माँगते हैं।",
           "work": "काम", "agreed": "तय रकम", "received": "दर्ज भुगतान", "note": "वैकल्पिक टिप्पणी",
           "confirm": "विवरण सही हैं", "dispute": "कुछ विवरण गलत हैं", "unpaid": "मैंने भुगतान नहीं किया",
           "incomplete": "काम पूरा नहीं हुआ", "send": "जवाब भेजें", "thanks": "जवाब दर्ज हो गया।",
           "gone": "यह लिंक समाप्त हो गया है या इसका जवाब दिया जा चुका है।"},
}


def page(claim: PublicConfirmation | None, token: str) -> str:
    if claim is None:
        return "<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width'><h1>Link unavailable</h1><p>This confirmation link is expired or already answered.</p>"
    words = LABELS[claim.language]
    esc = lambda value: escape(str(value), quote=True)
    amount = lambda value: "Not provided" if value is None else f"₹{value / 100:,.2f}"
    choices = [("CONFIRMED", words["confirm"]), ("DISPUTED", words["dispute"]),
               ("NOT_PAID", words["unpaid"]), ("NOT_COMPLETED", words["incomplete"])]
    radios = "".join(f"<label><input required type=radio name=response value='{key}'> {esc(label)}</label>" for key, label in choices)
    return f"""<!doctype html><html lang='{claim.language}'><meta charset=utf-8>
<meta name=viewport content='width=device-width,initial-scale=1'><title>{esc(words['title'])}</title>
<style>body{{font:18px/1.5 system-ui;max-width:36rem;margin:24px auto;padding:16px;background:#f1f6ff;color:#131b2e}}main{{background:white;padding:22px;border-radius:18px}}h1{{font-size:24px}}.amount{{font-size:26px;font-weight:700}}label{{display:block;padding:12px 4px}}button{{padding:14px 20px;background:#1f5fe0;color:white;border:0;border-radius:10px;font-size:17px}}small{{color:#555}}</style><main>
<h1>{esc(words['title'])}</h1><p>{esc(words['from'].format(name=claim.worker_name))}</p>
<p><b>{esc(words['work'])}:</b> {esc(claim.work_description)}</p>
<p><b>{esc(words['agreed'])}:</b> {amount(claim.agreed_amount_paise)}</p>
<p><b>{esc(words['received'])}:</b> {amount(claim.reported_received_paise)}</p>
<form method=post action='/c/claim/{esc(token)}'>{radios}<label>{esc(words['note'])}<br><textarea name=note maxlength=500></textarea></label>
<button type=submit>{esc(words['send'])}</button></form><small>Answers are kept separately from the worker's original claim and do not by themselves verify a payment.</small></main></html>"""
