"""Small worker-scoped TrustGraph summary for a dated financial report."""
from datetime import date
from uuid import UUID

from psycopg import Connection

from app.services.transaction_assessment import assess_work


def trustgraph_summary(db: Connection, worker: UUID, start: date, end: date) -> dict:
    row = db.execute('''with selected as (
            select worker_id,id,version from work_events
            where worker_id=%s and work_date between %s and %s
              and completion_status <> 'CANCELLED'
        )
        select
          (select count(*) from selected),
          (select count(*) from selected s where exists (
              select 1 from stage2_assessments a where a.worker_id=s.worker_id
                and a.aggregate_type='WORK_EVENT' and a.aggregate_id=s.id
                and a.aggregate_version=s.version)),
          (select count(*) from selected s join stage2_integrity_findings f
              on f.worker_id=s.worker_id and f.aggregate_id=s.id
                and f.aggregate_type='WORK_EVENT' and f.aggregate_version=s.version
              where f.status='OPEN' and f.category='CONTRADICTION'),
          (select count(*) from selected s join stage2_integrity_findings f
              on f.worker_id=s.worker_id and f.aggregate_id=s.id
                and f.aggregate_type='WORK_EVENT' and f.aggregate_version=s.version
              where f.status='OPEN' and f.category='EVIDENCE_GAP'),
          (select count(*) from selected s join stage2_integrity_findings f
              on f.worker_id=s.worker_id and f.aggregate_id=s.id
                and f.aggregate_type='WORK_EVENT' and f.aggregate_version=s.version
              where f.status='RESOLVED')''', (worker, start, end)).fetchone()
    return {'work_count': row[0], 'assessed_count': row[1],
            'open_contradictions': row[2], 'open_evidence_gaps': row[3],
            'resolved_findings': row[4]}


def transaction_documentation(db: Connection, worker: UUID, start: date, end: date) -> dict:
    """Dated, worker-scoped assurance summary. No customer identity is exported."""
    rows = db.execute('''select id,work_date from work_events
        where worker_id=%s and work_date between %s and %s
          and completion_status <> 'CANCELLED'
        order by work_date desc,id desc''', (worker, start, end)).fetchall()
    assessments = [(day, assess_work(db, worker, work_id)) for work_id, day in rows]
    scored = [a for _, a in assessments if a and a['assurance_score'] is not None]
    possible = sum(a['applicable_points'] for a in scored)
    earned = sum(a['earned_points'] for a in scored)
    return {
        'work_count': len(rows), 'scored_count': len(scored),
        'withheld_count': len(rows) - len(scored),
        'weighted_assurance': round(100 * earned / possible) if possible else None,
        'earned_points': earned, 'applicable_points': possible,
        'records': [{'work_id': a['work_id'], 'work_date': day.isoformat(),
                     'score': a['assurance_score'], 'coverage': a['assessment_coverage'],
                     'earned_points': a['earned_points'],
                     'applicable_points': a['applicable_points'],
                     'dimensions': a['dimensions'],
                     'missing_checks': [c['label'] for c in a['checks']
                                        if c['status'] in ('MISSING', 'CONFLICT')],
                     'contradictions': a['contradictions']}
                    for day, a in assessments if a],
    }
