"""Versioned, descriptive transaction assurance from stored worker-scoped records.

The score measures assessed documentation only; it is not creditworthiness,
fraud detection, payment verification, or an independent audit.
"""
from collections import Counter
from uuid import UUID

from psycopg import Connection

CHECKS = (
    ('arithmetic', 'Work and payment arithmetic consistency', 'P', 8),
    ('quantity_rate', 'Occupation-specific quantity/rate consistency', 'P', 7),
    ('allocation', 'Payment allocation and settlement consistency', 'P', 8),
    ('sequence', 'Date and transaction sequence consistency', 'P', 7),
    ('reference', 'Transaction reference consistency', 'A', 10),
    ('duplicates', 'Duplicate evidence and payment checks', 'A', 10),
    ('cross_source', 'Cross-source amount and direction matching', 'A', 10),
    ('issuer', 'Source independence and issuer authenticity', 'A', 10),
    ('receipt_ocr', 'Receipt and OCR consistency', 'E', 8),
    ('bank_platform', 'Bank or platform observation support', 'E', 12),
    ('customer', 'Customer acknowledgment support', 'E', 4),
    ('resolution', 'Resolution of relevant discrepancies', 'E', 6),
)


def assess_work(connection: Connection, worker: UUID, work_id: UUID) -> dict | None:
    w = connection.execute(
        """select w.id,w.work_date,w.completion_status,w.capture_status,w.due_date,
                  s.occupation_code,w.platform_deductions_paise,w.platform_net_settlement_paise
           from work_events w join income_streams s on s.worker_id=w.worker_id and s.id=w.income_stream_id
           where w.worker_id=%s and w.id=%s""", (worker, work_id)).fetchone()
    if not w:
        return None
    lines = connection.execute(
        'select id,agreed_amount_paise,quantity,unit,unit_rate_paise from work_line_items where worker_id=%s and work_event_id=%s',
        (worker, work_id)).fetchall()
    payments = connection.execute(
        """select a.id,p.id,p.paid_at,p.payment_method,p.reported_status,p.financial_class,
                  a.allocated_paise,p.amount_paise,p.reference,p.claim_kind
           from allocation_claims a join payment_claims p on p.worker_id=a.worker_id and p.id=a.payment_claim_id
           where a.worker_id=%s and a.work_event_id=%s""", (worker, work_id)).fetchall()
    payment_ids = [p[1] for p in payments]
    evidence = connection.execute(
        """select l.id,l.evidence_id,l.target_type from evidence_links l
           where l.worker_id=%s and ((l.target_type='WORK_EVENT' and l.target_id=%s)
             or (l.target_type='PAYMENT_CLAIM' and l.target_id=any(%s)))""",
        (worker, work_id, payment_ids)).fetchall()
    confirmations = connection.execute(
        """select r.id,r.response from confirmation_responses r
           join confirmation_requests q on q.worker_id=r.worker_id and q.id=r.request_id
           where r.worker_id=%s and ((q.target_type='WORK_EVENT' and q.target_id=%s)
             or (q.target_type='PAYMENT_CLAIM' and q.target_id=any(%s)))""",
        (worker, work_id, payment_ids)).fetchall()
    assessments = connection.execute(
        """select aggregate_version,snapshot,created_at from stage2_assessments
           where worker_id=%s and aggregate_type='WORK_EVENT' and aggregate_id=%s
           order by aggregate_version,created_at""", (worker, work_id)).fetchall()
    latest = assessments[-1][1] if assessments else {}
    findings = connection.execute(
        """select id,category,reason_code,explanation,status from stage2_integrity_findings
           where worker_id=%s and aggregate_type='WORK_EVENT' and aggregate_id=%s
             and aggregate_version=%s""",
        (worker, work_id, assessments[-1][0] if assessments else -1)).fetchall()
    contradictions = [str(f[3]) for f in findings if f[4] == 'OPEN'
                      and f[1] in ('CONTRADICTION', 'INVARIANT_FAILURE')]
    observations = connection.execute(
        """select eo.id,eo.amount_paise,eo.direction,eo.payment_status,eo.discrepancies,
                  p.amount_paise from stage2_evidence_observations eo
           join evidence_links el on el.worker_id=eo.worker_id and el.id=eo.evidence_link_id
           join payment_claims p on p.worker_id=el.worker_id and p.id=el.target_id
           where eo.worker_id=%s and el.target_type='PAYMENT_CLAIM' and p.id=any(%s)""",
        (worker, payment_ids)).fetchall()
    receipt = [p for p in payments if p[4] == 'REPORTED_RECEIVED' and p[5] in ('WORK_INCOME','OTHER_INCOME')
               and p[9] not in ('PLATFORM_GROSS','DEDUCTION','REFUND')]
    known_value = bool(lines and all(x[1] is not None for x in lines))
    value = sum(int(x[1]) for x in lines) if known_value else None
    paid = sum(int(p[6]) for p in receipt)
    ids = lambda values: [str(x) for x in values]
    scored = []

    def check(index: int, status: str, reason: str, evidence_ids=(), missing: str = '', action: str = ''):
        key, label, dimension, weight = CHECKS[index]
        earned = weight if status == 'PASS' else (weight / 2 if status == 'PARTIAL' else 0)
        scored.append({'id': key, 'label': label, 'dimension': dimension, 'weight': weight,
                       'earned_points': earned, 'status': status, 'reason': reason,
                       'evidence_record_ids': ids(evidence_ids), 'missing': missing, 'action': action})

    check(0, 'NOT_EVALUATED' if value is None or not payments else ('CONFLICT' if paid > value else 'PASS'),
          'Known work value and allocated receipts can be compared.' if value is not None else 'Agreed line value is incomplete.',
          [x[0] for x in lines], 'Agreed work value' if value is None else '', 'Review line amounts and payments.')
    measured = [x for x in lines if x[2] is not None and x[4] is not None and x[1] is not None]
    check(1, 'NOT_APPLICABLE' if not lines else ('NOT_EVALUATED' if not measured else
          ('CONFLICT' if any(abs(round(x[2]*x[4])-x[1]) > 1 for x in measured) else
           ('PARTIAL' if len(measured) < len(lines) else 'PASS'))),
          'Quantity × stored unit rate is compared with each agreed line amount; unmeasured lines are not assumed consistent.',
          [x[0] for x in measured], 'Quantity or unit rate' if not measured else '', 'Review the itemized quantity and rate.')
    check(2, 'NOT_EVALUATED' if not payments else ('CONFLICT' if any(p[6] > p[7] for p in payments) or
          (w[7] is not None and value is not None and w[7] + int(w[6] or 0) != value) else
          ('PARTIAL' if value is not None and 0 < paid < max(value-int(w[6] or 0), 0) else 'PASS')),
          'Allocated claims and any stored platform settlement are checked without treating deductions as receipts.',
          [p[0] for p in payments], 'Payment allocation' if not payments else '', 'Review allocations and settlement.')
    dated = bool(w[1] and receipt and all(p[2] for p in receipt))
    check(3, 'NOT_EVALUATED' if not dated else ('PARTIAL' if any(p[2].date() < w[1] for p in receipt) else 'PASS'),
          'Work and receipt dates are compared when both are recorded. A pre-work payment can be an advance and is not automatically a conflict.', [p[1] for p in receipt if p[2]],
          'Work or receipt date' if not dated else '', 'Record the actual dates.')
    references = [p[8] for p in receipt if p[8]]
    reused_reference = bool(references and connection.execute(
        """select 1 from payment_claims other
           join payment_claims current on current.worker_id=other.worker_id
             and current.reference=other.reference
           where current.worker_id=%s and current.id=any(%s)
             and other.id<>current.id
           limit 1""", (worker, payment_ids)).fetchone())
    check(4, 'NOT_APPLICABLE' if receipt and all(p[3] == 'CASH' for p in receipt) else
          ('MISSING' if not references or reused_reference else
           ('CONFLICT' if len(references) != len(set(references)) else 'PARTIAL')),
          'A reused worker-reported reference needs review; it is not issuer-authenticated.',
          [p[1] for p in receipt if p[8]],
          'Payment reference' if not references else '', 'Add a reference or matching source record.')
    distinct_evidence = {e[1] for e in evidence}
    reused_evidence = bool(distinct_evidence and connection.execute(
        """select 1 from evidence_links other
           join evidence_links current on current.worker_id=other.worker_id
             and current.evidence_id=other.evidence_id
           join payment_claims op on op.worker_id=other.worker_id and op.id=other.target_id
           join payment_claims cp on cp.worker_id=current.worker_id and cp.id=current.target_id
           join capture_sessions oc on oc.worker_id=op.worker_id and oc.id=op.capture_id
           join capture_sessions cc on cc.worker_id=cp.worker_id and cc.id=cp.capture_id
           where current.worker_id=%s and current.target_id=any(%s)
             and other.target_id<>current.target_id
             and oc.captured_at < cc.captured_at limit 1""",
        (worker, [work_id, *payment_ids])).fetchone())
    duplicate_finding = any('DUPLICATE' in str(f[2]) and f[4] == 'OPEN' for f in findings)
    check(5, 'CONFLICT' if duplicate_finding else ('MISSING' if reused_evidence else
          ('NOT_EVALUATED' if not assessments else 'PARTIAL')),
          'Repeated evidence links, allocations and confirmations are deduplicated and never add financial value. Multiple allocations of one claim can be valid.',
          distinct_evidence, 'Clarify reused evidence' if reused_evidence else
          ('Stage 2 duplicate review' if not assessments else ''), 'Review duplicate claims.')
    pae = [p.get('evidence_dimensions', {}) for p in latest.get('payment_claims', [])] if latest else []
    cross = any(x.get('payment_occurrence') == 2 for x in pae)
    check(6, 'PARTIAL' if cross else 'NOT_EVALUATED',
          'Stage 2 cross-source support is limited corroboration, not verified income.',
          payment_ids if cross else (), 'Comparable source observation' if not cross else '', 'Link a relevant source observation.')
    check(7, 'NOT_APPLICABLE' if receipt and all(p[3] == 'CASH' for p in receipt) else 'NOT_EVALUATED',
          'Issuer authenticity is not independently validated by KANAKKU.', (),
          'Authenticated issuer evidence', 'Review external account records if available.')
    matched_observations = [o for o in observations if o[1] == o[5] and o[2] == 'IN'
                            and o[3] == 'SUCCESS' and not o[4]]
    conflicted_observations = [o for o in observations if o[1] is not None and
                               (o[1] != o[5] or o[2] == 'OUT')]
    check(8, 'CONFLICT' if conflicted_observations else ('PARTIAL' if matched_observations else
          ('NOT_EVALUATED' if evidence else 'MISSING')),
          'Parsed evidence amount and direction are compared with the payment claim; OCR remains fallible and issuer authenticity is not established.',
          [o[0] for o in matched_observations or conflicted_observations],
          'Parsed receipt observation' if not observations else '', 'Review receipt details and OCR discrepancies.')
    check(9, 'NOT_APPLICABLE' if receipt and all(p[3] == 'CASH' for p in receipt) else
          ('PARTIAL' if cross else 'NOT_EVALUATED'),
          'A bank or platform observation can provide limited support; it is not independently verified.',
          payment_ids if cross else (), 'Matching observation' if not cross else '', 'Review imported observations.')
    delivery = 'DELIVERY' in (w[5] or '').upper()
    responses = {r[1] for r in confirmations}
    check(10, 'NOT_APPLICABLE' if delivery else ('CONFLICT' if responses & {'DISPUTED','NOT_PAID','NOT_COMPLETED'} else
          ('PARTIAL' if 'CONFIRMED' in responses else 'MISSING')),
          'Customer response is a scoped assertion and is not independent payment proof.' if not delivery else
          'Customer acknowledgment is not required for delivery platform work.',
          [r[0] for r in confirmations], 'Customer response' if not responses and not delivery else '',
          'Review or request a customer response if appropriate.')
    relevant = [f for f in findings if f[1] in ('CONTRADICTION','INVARIANT_FAILURE')]
    check(11, 'CONFLICT' if contradictions else ('PASS' if relevant and all(f[4] == 'RESOLVED' for f in relevant) else
          ('NOT_APPLICABLE' if not relevant else 'NOT_EVALUATED')),
          'Only an explicitly resolved relevant finding earns full credit; no finding is not a bonus.',
          [f[0] for f in relevant], 'Resolution of open finding' if contradictions else '',
          'Review unresolved findings in Income Inbox.')

    applicable = [c for c in scored if c['status'] != 'NOT_APPLICABLE']
    applicable_points = sum(c['weight'] for c in applicable)
    evaluated = [c for c in applicable if c['status'] != 'NOT_EVALUATED']
    coverage = round(sum(c['weight'] for c in evaluated) / applicable_points, 3) if applicable_points else 0
    earned = sum(c['earned_points'] for c in applicable)
    score = round(100 * earned / applicable_points) if coverage >= .5 and known_value else None
    dimensions = []
    for dim, label in [('P','Plausibility'),('A','Authenticity'),('E','Evidence')]:
        entries = [c for c in applicable if c['dimension'] == dim]
        possible = sum(c['weight'] for c in entries)
        points = sum(c['earned_points'] for c in entries)
        dimensions.append({'id': dim, 'label': label, 'earned_points': points,
                           'applicable_points': possible,
                           'score': round(100*points/possible) if possible and score is not None else None})
    return {'schema_version': 1, 'rubric_version': 'TRANSACTION_ASSURANCE_V1', 'work_id': str(work_id),
            'assurance_score': score, 'assessment_coverage': coverage, 'earned_points': earned,
            'applicable_points': applicable_points, 'assessment_status': 'WITHHELD' if score is None else
            ('NEEDS_REVIEW' if contradictions else 'ASSESSED_WITH_LIMITATIONS'),
            'formula': 'round(100 × earned_points / applicable_points); PASS=full, PARTIAL=half, CONFLICT/MISSING/NOT_EVALUATED=0; NOT_APPLICABLE excluded. Score withheld if coverage < 0.5 or agreed value unknown.',
            'dimensions': dimensions, 'checks': scored, 'contradictions': contradictions,
            'assessment_history': [{'aggregate_version': v, 'stage2_status': s.get('assessment_status'),
                                    'recorded_at': at.isoformat()} for v,s,at in assessments],
            'limitations': ['Documentation assurance is not credit eligibility, fraud certification, issuer verification, or an independent audit. Prior numeric scores are not persisted.']}


def work_summaries(connection: Connection, worker: UUID, limit: int = 100, offset: int = 0) -> dict:
    ids = [row[0] for row in connection.execute(
        'select id from work_events where worker_id=%s order by created_at desc,id limit %s offset %s',
        (worker, limit, offset)).fetchall()]
    assessments = [assess_work(connection, worker, work_id) for work_id in ids]
    items = [{'work_id': a['work_id'], 'assurance_score': a['assurance_score'],
              'assessment_coverage': a['assessment_coverage'], 'assessment_status': a['assessment_status'],
              'contradiction_count': len(a['contradictions']),
              'missing_evidence_count': sum(c['status'] == 'MISSING' for c in a['checks']),
              'assessment_pending': a['assurance_score'] is None}
             for a in assessments if a]
    scored = [a for a in assessments if a and a['assurance_score'] is not None]
    common = Counter(c['id'] for a in assessments if a for c in a['checks']
                     if c['status'] in ('MISSING','CONFLICT'))
    dimension_averages = {}
    for dim in ('P', 'A', 'E'):
        dimensions = [d for a in scored for d in a['dimensions'] if d['id'] == dim]
        possible = sum(d['applicable_points'] for d in dimensions)
        dimension_averages[dim] = round(100 * sum(d['earned_points'] for d in dimensions) / possible) if possible else None
    bands = {
        'higher': [a['work_id'] for a in scored if a['assurance_score'] >= 75],
        'moderate': [a['work_id'] for a in scored if 50 <= a['assurance_score'] < 75],
        'limited': [a['work_id'] for a in scored if a['assurance_score'] < 50],
        'withheld': [a['work_id'] for a in assessments if a and a['assurance_score'] is None],
    }
    unresolved_ids = [a['work_id'] for a in assessments if a and a['contradictions']]
    resolved_findings = sum(1 for a in assessments if a for c in a['checks']
                            if c['id'] == 'resolution' and c['status'] == 'PASS')
    return {'schema_version': 1, 'items': items, 'limit': limit, 'offset': offset,
            'has_more': len(ids) == limit, 'summary': {'assessed_count': len(scored),
            'withheld_count': len(items)-len(scored),
            'average_assurance_score': round(sum(a['assurance_score'] for a in scored)/len(scored)) if scored else None,
            'dimension_averages': dimension_averages,
            'unresolved_contradiction_count': sum(len(a['contradictions']) for a in assessments if a),
            'unresolved_work_ids': unresolved_ids,
            'resolved_finding_work_count': resolved_findings,
            'band_note': 'Higher, moderate, and limited are demonstration documentation categories only; they are not credit or fraud risk categories.',
            'demonstration_bands': {name: {'count': len(work_ids), 'work_ids': work_ids}
                                    for name, work_ids in bands.items()},
            'common_missing_checks': [{'id': k, 'count': v,
                                       'work_ids': [a['work_id'] for a in assessments if a and any(
                                           c['id'] == k and c['status'] in ('MISSING','CONFLICT') for c in a['checks'])]}
                                      for k,v in common.most_common(5)]}}
