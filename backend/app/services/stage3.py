"""Read-only, worker-scoped financial intelligence. All amounts are integer paise."""
from collections import defaultdict
from datetime import date
from statistics import mean, median, pstdev
from typing import Any
from uuid import UUID

from psycopg import Connection

from app.services import financial_history, stage2


def _day(value: str | None) -> date | None:
    try:
        return date.fromisoformat(value[:10]) if value else None
    except ValueError:
        return None


def _month(day: date) -> str:
    return day.strftime('%Y-%m')


def _sum(rows: list[dict], field: str) -> int:
    return sum(int(row.get(field) or 0) for row in rows)


def analyze(rows: list[dict], profile: dict, start: date, end: date,
            payments: dict[str, list[dict]] | None = None) -> dict[str, Any]:
    """Pure adapter: the profile is all-time context, never added to dated history."""
    if end < start:
        raise ValueError('End precedes start')
    payments = payments or {}
    work = [r for r in rows if r['kind'] == 'WORK' and r.get('status') != 'CANCELLED']
    selected = [r for r in rows if (d := _day(r.get('activity_date'))) and start <= d <= end]
    selected_work = [r for r in selected if r['kind'] == 'WORK' and r.get('status') != 'CANCELLED']
    expenses = [r for r in selected if r['kind'] == 'EXPENSE']
    movements = [r for r in selected if r['kind'] == 'MOVEMENT']
    # A work row is a service value; payment claims are cash. Movements are kept separate
    # because transfers, loans and repayments are not earned income.
    receipt_rows = []
    for r in work:
        for p in payments.get(r['id'], []):
            d = _day(p.get('paid_at'))
            if p.get('status') == 'REPORTED_RECEIVED' and d and start <= d <= end:
                receipt_rows.append({'work_id': r['id'], 'date': d.isoformat(),
                                     'amount_paise': int(p.get('allocated_paise') or 0),
                                     'method': p.get('method') or 'UNKNOWN', 'payment_id': p['id']})
    if payments:
        # Allocation claims can appear more than once for one payment across different work.
        # Their allocated amounts are disjoint; a repeated work row is ignored by ID.
        received = _sum(receipt_rows, 'amount_paise')
    else:
        received = _sum(selected_work, 'received_paise')
    business = [r for r in expenses if r.get('category') == 'BUSINESS_EXPENSE']
    personal = [r for r in expenses if r.get('category') != 'BUSINESS_EXPENSE']
    business_paise, personal_paise = _sum(business, 'amount_paise'), _sum(personal, 'amount_paise')
    occupation = defaultdict(lambda: {'work_value_paise': 0, 'received_paise': 0,
                                      'pending_paise': 0, 'work_count': 0, 'record_ids': []})
    for r in selected_work:
        entry = occupation[r.get('occupation') or 'OTHER']
        entry['work_value_paise'] += int(r.get('work_value_paise') or 0)
        entry['pending_paise'] += int(r.get('pending_paise') or 0)
        entry['work_count'] += 1
        entry['record_ids'].append(r['id'])
    by_id = {r['id']: r for r in work}
    for p in receipt_rows:
        occupation[by_id[p['work_id']].get('occupation') or 'OTHER']['received_paise'] += p['amount_paise']
    if not payments:
        for r in selected_work:
            occupation[r.get('occupation') or 'OTHER']['received_paise'] += int(r.get('received_paise') or 0)
    methods = defaultdict(int)
    for p in receipt_rows:
        methods[p['method']] += p['amount_paise']
    months = defaultdict(lambda: {'work_value_paise': 0, 'received_paise': 0,
                                  'business_expenses_paise': 0, 'record_ids': []})
    for r in selected_work:
        m = months[_month(_day(r['activity_date']))]
        m['work_value_paise'] += int(r.get('work_value_paise') or 0)
        m['record_ids'].append(r['id'])
        if not payments:
            m['received_paise'] += int(r.get('received_paise') or 0)
    for p in receipt_rows:
        months[p['date'][:7]]['received_paise'] += p['amount_paise']
    for r in business:
        months[r['activity_date'][:7]]['business_expenses_paise'] += int(r.get('amount_paise') or 0)
    month_list = [{'month': m, **v} for m, v in sorted(months.items())]
    observed = [v['received_paise'] for v in month_list if v['received_paise'] > 0]
    full_months = [v for v in month_list if start < date.fromisoformat(v['month'] + '-01')
                   and date.fromisoformat(v['month'] + '-01') < end.replace(day=1)]
    stable = [v['received_paise'] for v in full_months if v['received_paise'] > 0]
    pending = _sum(selected_work, 'pending_paise')
    missing = []
    if len(stable) < 3: missing.append('At least three complete recorded earning months are needed for income variability.')
    if not expenses: missing.append('No expenses recorded in this period; expense completeness cannot be assessed.')
    if any(r.get('work_value_paise') is None for r in selected_work): missing.append('Some work values are unknown.')
    if any(not r.get('activity_date') for r in rows): missing.append('Some records lack an activity date and are excluded from period totals.')
    if not payments: missing.append('Payment dates are unavailable; receipt timing uses work dates.')
    identity = {'established_canonical_receipts_paise': profile.get('established_canonical_receipts_paise', 0),
                'unresolved_payment_identity_count': profile.get('unresolved_payment_identity_count', 0),
                'limitations': profile.get('limitations', []), 'schema_version': profile.get('schema_version')}
    concentration = max((v['received_paise'] for v in occupation.values()), default=0) / received if received else None
    return {'schema_version': 1, 'period': {'start': start.isoformat(), 'end': end.isoformat()},
            'generated_on': date.today().isoformat(), 'worker_id': profile.get('worker_id'),
            'overview': {'work_value_paise': _sum(selected_work, 'work_value_paise'),
                         'unknown_work_count': sum(r.get('work_value_paise') is None for r in selected_work),
                         'received_paise': received, 'pending_paise': pending,
                         'unknown_pending_count': sum(r.get('pending_paise') is None for r in selected_work),
                         'business_expenses_paise': business_paise, 'personal_expenses_paise': personal_paise,
                         'net_business_cash_flow_paise': received-business_paise,
                         'recorded_remaining_cash_flow_paise': received-business_paise-personal_paise,
                         'active_earning_days': len({r['activity_date'] for r in selected_work if r.get('activity_date')}),
                         'work_count': len(selected_work)},
            'months': month_list, 'occupations': dict(occupation), 'payment_methods': dict(methods),
            'receipts': receipt_rows, 'collections': [dict(id=r['id'], date=r.get('activity_date'),
                occupation=r.get('occupation'), pending_paise=r.get('pending_paise'),
                received_paise=r.get('received_paise'), partial=bool(r.get('received_paise') and r.get('pending_paise')))
                for r in selected_work if (r.get('pending_paise') or 0) > 0],
            'stability': {'average_recorded_monthly_paise': round(mean(observed)) if observed else None,
                          'median_recorded_monthly_paise': round(median(observed)) if observed else None,
                          'coefficient_of_variation': round(pstdev(stable)/mean(stable), 3) if len(stable) >= 3 and mean(stable) else None,
                          'recorded_month_count': len(observed), 'income_source_concentration': round(concentration, 3) if concentration is not None else None,
                          'seasonality': 'Insufficient history: two or more years of comparable recorded months are needed.'},
            'readiness': {'income_history': len(observed), 'collection_pending_paise': pending,
                          'evidence_limitations': profile.get('limitations', []),
                          'pending_discrepancies': len(profile.get('findings', [])),
                          'household_authorized': bool(profile.get('household_assessment') and
                                                       profile['household_assessment'].get('consent_status') == 'GRANTED')},
            'reconciliation': identity, 'missing_information': missing,
            'record_ids': [r['id'] for r in selected]}


def snapshot(connection: Connection, worker: UUID, start: date, end: date) -> dict:
    rows = financial_history.list_history(connection, worker)
    profile = stage2.financial_profile_snapshot(connection, worker)
    detail = {r['id']: financial_history.work_detail(connection, worker, UUID(r['id']))['payments']
              for r in rows if r['kind'] == 'WORK' and r.get('status') != 'CANCELLED'}
    result = analyze(rows, profile, start, end, detail)
    due = {str(r[0]): r[1] for r in connection.execute(
        'select id,due_date from work_events where worker_id=%s and due_date is not null',
        (worker,)).fetchall()}
    for item in result['collections']:
        deadline = due.get(item['id'])
        item['due_date'] = deadline.isoformat() if deadline else None
        item['overdue'] = bool(deadline and deadline < date.today())
    return result


def answer(question: str, data: dict) -> dict:
    q = question.casefold()
    o = data['overview']
    money = lambda n: f"₹{n/100:,.2f}"
    if any(s in q for s in ('owe', 'pending', 'due', 'பாக்கி', 'கடன்')):
        records = sorted(data['collections'], key=lambda r: r['pending_paise'] or 0, reverse=True)
        response = f"Recorded pending payments: {money(o['pending_paise'])} across {len(records)} work records."
        ids = [r['id'] for r in records]
    elif any(s in q for s in ('spend', 'expense', 'செலவு')):
        response = f"Business expenses: {money(o['business_expenses_paise'])}; personal expenses: {money(o['personal_expenses_paise'])}."
        ids = data['record_ids']
    elif any(s in q for s in ('cash flow', 'cashflow', 'கையிருப்பு')):
        response = f"Recorded business cash flow: {money(o['net_business_cash_flow_paise'])}. After personal expenses: {money(o['recorded_remaining_cash_flow_paise'])}. Missing cash transactions may change this."
        ids = data['record_ids']
    elif any(s in q for s in ('occupation', 'which work', 'வேலை')):
        ordered = sorted(data['occupations'].items(), key=lambda x: x[1]['received_paise'], reverse=True)
        response = 'Recorded receipts by occupation: ' + ', '.join(f"{k}: {money(v['received_paise'])}" for k,v in ordered) if ordered else 'No dated occupation income is recorded for this period.'
        ids = [i for _,v in ordered for i in v['record_ids']]
    elif any(s in q for s in ('missing', 'குறை')):
        response = ' '.join(data['missing_information']) or 'No specific missing records were detected; unrecorded activity cannot be assessed.'
        ids = []
    elif any(s in q for s in ('weak', 'month', 'season', 'மாதம்')) and 'earn' not in q:
        months = data['months']
        low = min(months, key=lambda m: m['received_paise']) if months else None
        response = f"Lowest recorded receipt month: {low['month']} ({money(low['received_paise'])}). Missing months are not zero income." if low else 'No dated monthly receipts are recorded.'
        ids = low['record_ids'] if low else []
    else:
        response = f"Recorded receipts for this period: {money(o['received_paise'])}. Work value: {money(o['work_value_paise'])}; pending: {money(o['pending_paise'])}."
        ids = data['record_ids']
    return {'answer': response, 'supporting_work_ids': ids[:30], 'period': data['period'],
            'limitations': data['missing_information'][:3]}
