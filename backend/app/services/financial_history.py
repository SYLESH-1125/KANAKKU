"""Worker-scoped Phase 1 reads. Observations never become financial rows here."""

from typing import Any
from uuid import UUID

from psycopg import Connection

WORK = """with amounts as (
  select worker_id, work_event_id, count(*) filter (where agreed_amount_paise is null) unknown,
         coalesce(sum(agreed_amount_paise), 0) total
  from work_line_items where worker_id=%s group by worker_id, work_event_id
), paid as (
  select a.worker_id, a.work_event_id,
         coalesce(sum(a.allocated_paise) filter (where p.reported_status='REPORTED_RECEIVED'),0) received,
         array_agg(distinct p.payment_method) filter (where p.reported_status='REPORTED_RECEIVED') methods
  from allocation_claims a join payment_claims p
    on p.worker_id=a.worker_id and p.id=a.payment_claim_id
  where a.worker_id=%s group by a.worker_id,a.work_event_id
)
select w.id, s.label, s.occupation_code, c.display_name,
       (select string_agg(l.description, ', ' order by l.id) from work_line_items l
        where l.worker_id=w.worker_id and l.work_event_id=w.id),
       w.work_date, w.created_at, w.completion_status, w.capture_status,
       case when coalesce(a.unknown,1)=0 then a.total else null end,
       coalesce(p.received,0),
       case when coalesce(a.unknown,1)=0 then
         greatest(a.total-coalesce(w.platform_deductions_paise,0)-coalesce(p.received,0),0)
         else null end,
       coalesce(w.platform_deductions_paise,0), w.version,
       src.source_type, coalesce(p.methods,'{}'),
       (select count(*) from evidence_links el where el.worker_id=w.worker_id and
         ((el.target_type='WORK_EVENT' and el.target_id=w.id) or
          (el.target_type='PAYMENT_CLAIM' and el.target_id in
            (select payment_claim_id from allocation_claims where worker_id=w.worker_id and work_event_id=w.id))))
from work_events w
join income_streams s on s.worker_id=w.worker_id and s.id=w.income_stream_id
left join counterparties c on c.worker_id=w.worker_id and c.id=w.counterparty_id
left join amounts a on a.worker_id=w.worker_id and a.work_event_id=w.id
left join paid p on p.worker_id=w.worker_id and p.work_event_id=w.id
left join source_observations src on src.worker_id=w.worker_id and src.id=w.source_observation_id
where w.worker_id=%s"""


def _work(row: tuple) -> dict[str, Any]:
    return {
        "id": str(row[0]), "kind": "WORK", "income_stream": row[1],
        "occupation": row[2], "counterparty": row[3], "description": row[4] or "Work",
        "activity_date": row[5].isoformat() if row[5] else None,
        "created_at": row[6].isoformat(), "status": row[7], "capture_status": row[8],
        "work_value_paise": int(row[9]) if row[9] is not None else None,
        "received_paise": int(row[10]),
        "pending_paise": int(row[11]) if row[11] is not None else None,
        "deductions_paise": int(row[12]),
        "version": row[13], "source": row[14] or "UNKNOWN",
        "payment_methods": row[15], "evidence_count": row[16],
    }


def list_history(connection: Connection, worker: UUID) -> list[dict[str, Any]]:
    works = [_work(r) for r in connection.execute(WORK + " order by w.created_at desc", (worker, worker, worker)).fetchall()]
    expenses = [{
        "id": str(r[0]), "kind": "EXPENSE", "description": r[1], "category": r[2],
        "financial_class": "BUSINESS_EXPENSE",
        "amount_paise": r[3], "activity_date": r[4].date().isoformat() if r[4] else None,
        "created_at": r[5].isoformat(), "source": r[6] or "UNKNOWN",
    } for r in connection.execute("""select e.id,e.description,e.category,e.amount_paise,e.paid_at,e.created_at,
        s.source_type from expense_claims e left join source_observations s
        on s.worker_id=e.worker_id and s.id=e.source_observation_id
        where e.worker_id=%s order by e.created_at desc""", (worker,)).fetchall()]
    movements = [{
        "id": str(r[0]), "kind": "MOVEMENT", "description": r[1] or r[2].replace('_', ' ').title(),
        "category": r[2], "direction": r[3], "amount_paise": r[4],
        "activity_date": r[5].date().isoformat() if r[5] else None,
        "created_at": r[6].isoformat(), "source": r[7] or "UNKNOWN",
    } for r in connection.execute("""select m.id,m.description,m.category,m.direction,m.amount_paise,
        m.occurred_at,m.created_at,s.source_type from money_movements m
        left join source_observations s on s.worker_id=m.worker_id and s.id=m.source_observation_id
        where m.worker_id=%s order by m.created_at desc""", (worker,)).fetchall()]
    return sorted([*works, *expenses, *movements], key=lambda r: r["created_at"], reverse=True)


def work_detail(connection: Connection, worker: UUID, work_id: UUID) -> dict[str, Any] | None:
    row = connection.execute(WORK + " and w.id=%s", (worker, worker, worker, work_id)).fetchone()
    if row is None:
        return None
    result = _work(row)
    result["payments"] = [{
        "id": str(p[0]), "amount_paise": int(p[1]), "method": p[2], "claim_kind": p[3],
        "status": p[4], "paid_at": p[5].isoformat() if p[5] else None,
        "reference": p[6], "allocated_paise": int(p[7]), "source": p[8] or "UNKNOWN",
    } for p in connection.execute("""select p.id,p.amount_paise,p.payment_method,p.claim_kind,
        p.reported_status,p.paid_at,p.reference,a.allocated_paise,s.source_type
        from allocation_claims a join payment_claims p
        on p.worker_id=a.worker_id and p.id=a.payment_claim_id
        left join source_observations s on s.worker_id=p.worker_id and s.id=p.source_observation_id
        where a.worker_id=%s and a.work_event_id=%s order by p.created_at,p.id""",
        (worker, work_id)).fetchall()]
    result["evidence"] = [{
        "id": str(e[0]), "target_type": e[1], "target_id": str(e[2]),
        "file_name": e[3], "created_at": e[4].isoformat(),
    } for e in connection.execute("""select e.id,l.target_type,l.target_id,e.file_name,e.created_at
        from evidence_links l join evidence_items e
        on e.worker_id=l.worker_id and e.id=l.evidence_id
        where l.worker_id=%s and (l.target_type='WORK_EVENT' and l.target_id=%s
          or l.target_type='PAYMENT_CLAIM' and l.target_id in
            (select payment_claim_id from allocation_claims where worker_id=%s and work_event_id=%s))
        order by e.created_at""", (worker, work_id, worker, work_id)).fetchall()]
    return result
