"""Persist exact worker-approved report projections and enforce each bearer access."""
from __future__ import annotations

import hashlib
import secrets
from datetime import UTC, date, datetime, timedelta
from uuid import UUID, uuid4

from psycopg import Connection
from psycopg.types.json import Jsonb

from app.core.errors import Problem
from app.services import stage3
from app.services.stage3_report import SECTIONS, build_report
from app.services.stage3_report_context import transaction_documentation, trustgraph_summary


def _digest(token: str) -> str:
    return hashlib.sha256(token.encode('utf-8')).hexdigest()


def preview(db: Connection, worker: UUID, sections: list[str], start: date, end: date) -> dict:
    if not sections or len(set(sections)) != len(sections) or any(section not in SECTIONS for section in sections):
        raise Problem(422, 'INVALID_SECTION', 'Choose one or more available information sections.')
    if start > end or (end - start).days > 1096:
        raise Problem(422, 'INVALID_PERIOD', 'Choose a reporting period of at most three years.')
    data = stage3.snapshot(db, worker, start, end)
    if 'trustgraph_summary' in sections:
        data['trustgraph_summary'] = trustgraph_summary(db, worker, start, end)
    if 'transaction_documentation' in sections:
        data['transaction_documentation'] = transaction_documentation(db, worker, start, end)
    if 'authorized_household_summary' in sections and not data.get('readiness', {}).get('household_authorized'):
        raise Problem(403, 'HOUSEHOLD_NOT_AUTHORIZED', 'Household information is not authorized for sharing.')
    row = db.execute('select profile,demo_synthetic from workers where id=%s', (worker,)).fetchone()
    if row is None:
        raise Problem(404, 'WORKER_NOT_FOUND', 'Worker not found.')
    return build_report(data, sections=sections, worker_profile=row[0] or {},
                        include_household='authorized_household_summary' in sections,
                        demo_synthetic=row[1])


def create_grant(db: Connection, worker: UUID, recipient: str, purpose: str,
                 sections: list[str], start: date, end: date, expires_in_hours: int) -> dict:
    if not recipient.strip() or not purpose.strip() or len(recipient) > 200 or len(purpose) > 500:
        raise Problem(422, 'INVALID_GRANT', 'Provide a recipient and purpose.')
    if not 1 <= expires_in_hours <= 168:
        raise Problem(422, 'INVALID_EXPIRY', 'Access must expire within seven days.')
    projection = preview(db, worker, sections, start, end)
    token = secrets.token_urlsafe(32)
    grant_id = uuid4()
    expires = datetime.now(UTC) + timedelta(hours=expires_in_hours)
    with db.transaction():
        db.execute('''insert into stage4_grants
            (id, worker_id, token_digest, recipient, purpose, sections,
             period_start, period_end, snapshot_version, snapshot, expires_at)
            values (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)''',
            (grant_id, worker, _digest(token), recipient.strip(), purpose.strip(),
             Jsonb(sections), start, end, str(projection['source_snapshot_version']),
             Jsonb(projection), expires))
    return {'id': str(grant_id), 'token': token, 'expires_at': expires.isoformat(),
            'snapshot': projection}


def read_grant(db: Connection, token: str, action: str = 'VIEW') -> dict:
    if action not in ('VIEW', 'PDF', 'CLARIFICATION') or len(token) > 256:
        raise Problem(404, 'ACCESS_NOT_FOUND', 'This access is unavailable.')
    # Digest lookup keeps raw access references out of storage and query logs.
    with db.transaction():
        row = db.execute('''select id, worker_id, recipient, purpose, snapshot, expires_at,
                                  revoked_at, sections, period_start, period_end
                           from stage4_grants where token_digest=%s for share''', (_digest(token),)).fetchone()
        if row is None or row[6] is not None or row[5] <= datetime.now(UTC):
            raise Problem(404, 'ACCESS_UNAVAILABLE', 'This access has expired or been revoked.')
        if 'authorized_household_summary' in row[7]:
            current = stage3.snapshot(db, row[1], row[8], row[9])
            if not current.get('readiness', {}).get('household_authorized'):
                raise Problem(404, 'ACCESS_UNAVAILABLE', 'Household authorization has changed.')
        db.execute('insert into stage4_access_events (id, grant_id, action) values (%s,%s,%s)',
                   (uuid4(), row[0], action))
    return {'grant_id': str(row[0]), 'worker_id': str(row[1]), 'recipient': row[2],
            'purpose': row[3], 'snapshot': row[4], 'expires_at': row[5].isoformat()}


def list_grants(db: Connection, worker: UUID) -> list[dict]:
    rows = db.execute('''select id, recipient, purpose, sections, period_start, period_end,
                              snapshot_version, created_at, expires_at, revoked_at
                       from stage4_grants where worker_id=%s order by created_at desc''', (worker,)).fetchall()
    result = []
    for row in rows:
        events = db.execute('''select action, created_at from stage4_access_events
                               where grant_id=%s order by created_at desc''', (row[0],)).fetchall()
        result.append({'id': str(row[0]), 'recipient': row[1], 'purpose': row[2],
                       'sections': row[3], 'period': {'start': row[4].isoformat(), 'end': row[5].isoformat()},
                       'snapshot_version': row[6], 'created_at': row[7].isoformat(),
                       'expires_at': row[8].isoformat(),
                       'revoked_at': row[9].isoformat() if row[9] else None,
                       'access_events': [{'action': event[0], 'created_at': event[1].isoformat()}
                                         for event in events]})
    return result


def revoke_grant(db: Connection, worker: UUID, grant_id: UUID) -> dict:
    with db.transaction():
        row = db.execute('''update stage4_grants set revoked_at=now()
                            where id=%s and worker_id=%s and revoked_at is null
                            returning revoked_at''', (grant_id, worker)).fetchone()
        if row is None:
            raise Problem(404, 'GRANT_NOT_FOUND', 'Active grant not found.')
        db.execute('insert into stage4_access_events (id, grant_id, action) values (%s,%s,%s)',
                   (uuid4(), grant_id, 'REVOKED'))
    return {'id': str(grant_id), 'revoked_at': row[0].isoformat()}
