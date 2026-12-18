"""Read-only, worker-scoped financial intelligence. All amounts are integer paise."""
from collections import defaultdict
from datetime import date
from decimal import Decimal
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
    # A revision is represented by the latest work row, never an additional event.
    unique = {r['id']: r for r in rows}
    rows = list(unique.values())
    work = [r for r in rows if r['kind'] == 'WORK' and r.get('status') != 'CANCELLED']
    selected = [r for r in rows if (d := _day(r.get('activity_date'))) and start <= d <= end]
    selected_work = [r for r in selected if r['kind'] == 'WORK' and r.get('status') != 'CANCELLED']
    expenses = [r for r in selected if r['kind'] == 'EXPENSE']
    # A work row is a service value; payment claims are cash. Movements are kept separate
    # because transfers, loans and repayments are not earned income.
    receipt_rows = []
    payment_allocations = set()
    undated_receipts = 0
    for r in work:
        for p in payments.get(r['id'], []):
            d = _day(p.get('paid_at'))
            allocation_key = p.get('allocation_id') or (r['id'], p['id'], p.get('allocated_paise'))
            if allocation_key in payment_allocations:
                continue
            payment_allocations.add(allocation_key)
            eligible = (p.get('status') == 'REPORTED_RECEIVED'
                        and p.get('financial_class', 'WORK_INCOME') in ('WORK_INCOME', 'OTHER_INCOME')
                        and p.get('claim_kind', 'RECEIPT') not in ('PLATFORM_GROSS', 'DEDUCTION', 'REFUND'))
            if eligible and not d:
                undated_receipts += 1
            if eligible and d and start <= d <= end:
                receipt_rows.append({'work_id': r['id'], 'date': d.isoformat(),
                                     'amount_paise': int(p.get('allocated_paise') or 0),
                                     'method': p.get('method') or 'UNKNOWN', 'payment_id': p['id']})
    if payments:
        # Allocation claims can appear more than once for one payment across different work.
        # Their allocated amounts are disjoint; a repeated work row is ignored by ID.
        received = _sum(receipt_rows, 'amount_paise')
    else:
        received = _sum(selected_work, 'received_paise')
    personal_categories = {'HOUSEHOLD_EXPENSE', 'PERSONAL_EXPENSE'}
    personal = [r for r in expenses if r.get('category') in personal_categories or
                r.get('financial_class') in personal_categories]
    business = [r for r in expenses if r not in personal and
                (r.get('category') == 'BUSINESS_EXPENSE' or r.get('financial_class') == 'BUSINESS_EXPENSE')]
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
    for index, item in enumerate(month_list):
        window = month_list[max(0, index-2):index+1]
        item['rolling_three_recorded_months_paise'] = round(mean(x['received_paise'] for x in window)) if len(window) == 3 else None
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
    if undated_receipts: missing.append(f'{undated_receipts} received payment allocations lack payment dates and are excluded from period receipts.')
    identity = {'established_canonical_receipts_paise': profile.get('established_canonical_receipts_paise', 0),
                'unresolved_payment_identity_count': profile.get('unresolved_payment_identity_count', 0),
                'limitations': profile.get('limitations', []), 'schema_version': profile.get('schema_version')}
    concentration = max((v['received_paise'] for v in occupation.values()), default=0) / received if received else None
    seasonal = seasonality(month_list)
    occupied = occupation_insights(selected_work, selected, receipt_rows, payments)
    evidence_count = sum(1 for r in selected_work if (r.get('evidence_count') or 0) > 0)
    collection_rate = (received / (received + pending)) if received + pending else None
    readiness = {
        'income_history': len(observed), 'collection_pending_paise': pending,
        'evidence_limitations': profile.get('limitations', []),
        'pending_discrepancies': len(profile.get('findings', [])),
        'household_authorized': bool(profile.get('household_assessment') and
                                     profile['household_assessment'].get('consent_status') == 'CONSENTED_SCOPE'),
        'household_assessment': profile.get('household_assessment') if profile.get('household_assessment') and
                                profile['household_assessment'].get('consent_status') == 'CONSENTED_SCOPE' else None,
        'indicators': [
            {'name': 'Income history', 'state': 'Well documented' if len(observed) >= 12 else 'Insufficient history',
             'detail': f'{len(observed)} recorded earning {"month" if len(observed) == 1 else "months"}',
             'action': 'Record work consistently'},
            {'name': 'Income consistency', 'state': 'Insufficient history' if len(stable) < 3 else ('Needs attention' if pstdev(stable)/mean(stable) > .5 else 'Well documented'),
             'detail': 'Based on complete recorded months only', 'action': 'Review monthly variations'},
            {'name': 'Income diversity', 'state': 'Missing information' if not occupation else ('Needs attention' if concentration is not None and concentration > .8 else 'Well documented'),
             'detail': f'{len(occupation)} recorded {"occupation" if len(occupation) == 1 else "occupations"}',
             'action': 'Review occupation contributions'},
            {'name': 'Payment collection', 'state': 'Needs attention' if pending else 'Well documented',
             'detail': f'₹{pending / 100:,.2f} outstanding on selected work',
             'action': 'Follow up on pending payments' if pending else 'Review collection history'},
            {'name': 'Expenses', 'state': 'Missing information' if not expenses else 'Under review',
             'detail': f'{len(expenses)} expense {"record" if len(expenses) == 1 else "records"}',
             'action': 'Record business and personal expenses'},
            {'name': 'Supporting evidence', 'state': 'Needs attention' if evidence_count < len(selected_work) else 'Well documented',
             'detail': f'{evidence_count} of {len(selected_work)} work records have linked evidence', 'action': 'Add available receipts or confirmations'},
            {'name': 'Discrepancies', 'state': 'Under review' if profile.get('findings') else 'Well documented',
             'detail': f"{len(profile.get('findings', []))} current findings", 'action': 'Review Income Inbox'},
            {'name': 'Household information', 'state': 'Well documented' if profile.get('household_assessment') and profile['household_assessment'].get('consent_status') == 'CONSENTED_SCOPE' else 'Missing information',
             'detail': 'Only an authorized household assessment is included', 'action': 'Review household authorization'},
        ]}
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
                         'work_count': len(selected_work),
                         'platform_deductions_paise': _sum(selected_work, 'deductions_paise')},
            'months': month_list, 'occupations': dict(occupation), 'payment_methods': dict(methods),
            'occupation_insights': occupied, 'seasonality': seasonal,
            'receipts': receipt_rows,
            'expenses': [{'id': r['id'], 'date': r.get('activity_date'), 'category': r.get('category'),
                          'amount_paise': r.get('amount_paise'), 'description': r.get('description')} for r in expenses],
            'movements': [{'date': r.get('activity_date'), 'category': r.get('category'),
                           'direction': r.get('direction'), 'amount_paise': r.get('amount_paise')}
                          for r in selected if r['kind'] == 'MOVEMENT'],
            'collections': [{'id': r['id'], 'date': r.get('activity_date'),
                'occupation': r.get('occupation'), 'pending_paise': r.get('pending_paise'),
                'received_paise': r.get('received_paise'), 'partial': bool(r.get('received_paise') and r.get('pending_paise'))}
                for r in selected_work if (r.get('pending_paise') or 0) > 0],
            'stability': {'average_recorded_monthly_paise': round(mean(observed)) if observed else None,
                          'median_recorded_monthly_paise': round(median(observed)) if observed else None,
                          'coefficient_of_variation': round(pstdev(stable)/mean(stable), 3) if len(stable) >= 3 and mean(stable) else None,
                          'recorded_month_count': len(observed), 'income_source_concentration': round(concentration, 3) if concentration is not None else None,
                          'seasonality': seasonal['explanation'],
                          'collection_rate': round(collection_rate, 3) if collection_rate is not None else None},
            'readiness': readiness,
            'reconciliation': identity, 'missing_information': missing,
            'record_ids': [r['id'] for r in selected]}


def seasonality(months: list[dict]) -> dict:
    """Only identify repeated relative peaks/troughs in adequately covered calendar years."""
    by_year = defaultdict(dict)
    for item in months:
        if item['received_paise'] > 0:
            year, month = map(int, item['month'].split('-'))
            by_year[year][month] = item['received_paise']
    years = [year for year, values in by_year.items() if len(values) >= 8]
    if len(years) < 2:
        return {'supported': False, 'observations': [], 'explanation':
                'At least two years with eight recorded earning months each are needed for annual seasonality.',
                'coverage': {str(y): len(v) for y, v in by_year.items()}}
    observations = []
    for month in range(1, 13):
        values = [by_year[y][month] for y in years if month in by_year[y]]
        if len(values) < 2:
            continue
        relative = [by_year[y][month] / median(by_year[y].values()) for y in years if month in by_year[y]]
        if all(v >= 1.15 for v in relative):
            direction = 'higher'
        elif all(v <= .85 for v in relative):
            direction = 'lower'
        else:
            continue
        observations.append({'month': month, 'direction': direction,
                             'years': [y for y in years if month in by_year[y]],
                             'values_paise': values,
                             'explanation': f'Recorded receipts were {direction} than each year’s median in {date(2000,month,1).strftime("%B")} across {len(values)} comparable years.'})
    return {'supported': True, 'observations': observations,
            'explanation': f'{len(observations)} repeated monthly patterns across {len(years)} adequately recorded years.' if observations else 'No repeated high or low month meets the comparison threshold.',
            'coverage': {str(y): len(v) for y, v in by_year.items()}}


def occupation_insights(work: list[dict], selected: list[dict], receipts: list[dict], payments: dict) -> dict:
    results = {}
    for code in sorted({r.get('occupation') or 'OTHER' for r in work}):
        items = [r for r in work if (r.get('occupation') or 'OTHER') == code]
        ids = {r['id'] for r in items}
        known = [r['work_value_paise'] for r in items if r.get('work_value_paise') is not None]
        received = sum(p['amount_paise'] for p in receipts if p['work_id'] in ids) if payments else _sum(items, 'received_paise')
        entry = {'work_count': len(items), 'known_average_work_value_paise': round(mean(known)) if known else None,
                 'received_paise': received, 'pending_paise': _sum(items, 'pending_paise'),
                 'active_days': len({r['activity_date'] for r in items if r.get('activity_date')}),
                 'platform_deductions_paise': _sum(items, 'deductions_paise'), 'record_ids': list(ids)}
        name = code.upper()
        if 'DELIVERY' in name:
            entry['gross_earnings_paise'] = _sum(items, 'work_value_paise')
            entry['net_settlement_paise'] = entry['gross_earnings_paise'] - entry['platform_deductions_paise']
            entry['received_per_active_day_paise'] = round(received / entry['active_days']) if entry['active_days'] else None
        if 'TAILOR' in name:
            entry['average_order_value_paise'] = entry['known_average_work_value_paise']
        if 'DAIRY' in name:
            lines = [line for item in items for line in item.get('line_items', [])]
            litres = [line for line in lines if str(line.get('unit') or '').upper() in ('L', 'LITRE', 'LITRES', 'LITER', 'LITERS')
                      and line.get('quantity') is not None]
            quantity = sum((Decimal(str(line['quantity'])) for line in litres), Decimal(0))
            entry['quantity_litres'] = float(quantity) if litres else None
            amount = sum(int(line['agreed_amount_paise']) for line in litres if line.get('agreed_amount_paise') is not None)
            known_quantity = sum((Decimal(str(line['quantity'])) for line in litres if line.get('agreed_amount_paise') is not None), Decimal(0))
            entry['rate_per_litre_paise'] = round(Decimal(amount) / known_quantity) if known_quantity else None
            entry['line_items'] = [{'work_id': item['id'], 'quantity_litres': line.get('quantity'),
                                    'agreed_amount_paise': line.get('agreed_amount_paise'),
                                    'rate_per_litre_paise': round(Decimal(line['agreed_amount_paise']) / Decimal(str(line['quantity'])))
                                    if line.get('agreed_amount_paise') is not None and line.get('quantity') else None}
                                   for item in items for line in item.get('line_items', []) if line in litres]
            if not litres:
                entry['missing_detail'] = 'No recorded litre quantity is available for this period.'
        if 'TUITION' in name:
            entry['fee_months'] = len({r['activity_date'][:7] for r in items if r.get('activity_date')})
        results[code] = entry
    return results


def snapshot(connection: Connection, worker: UUID, start: date, end: date) -> dict:
    rows = financial_history.list_history(connection, worker)
    works_by_id = {r['id']: r for r in rows if r['kind'] == 'WORK'}
    for line in connection.execute(
        """select l.work_event_id,l.quantity,l.unit,l.agreed_amount_paise
           from work_line_items l join work_events w on w.worker_id=l.worker_id and w.id=l.work_event_id
           join income_streams s on s.worker_id=w.worker_id and s.id=w.income_stream_id
           where l.worker_id=%s and upper(s.occupation_code) like '%%DAIRY%%'""", (worker,)).fetchall():
        work = works_by_id.get(str(line[0]))
        if work is not None:
            work.setdefault('line_items', []).append({'quantity': str(line[1]) if line[1] is not None else None,
                                                        'unit': line[2], 'agreed_amount_paise': line[3]})
    profile = stage2.financial_profile_snapshot(connection, worker)
    detail = defaultdict(list)
    for p in connection.execute(
        """select a.id,a.work_event_id,p.id,a.allocated_paise,p.payment_method,p.claim_kind,
                  p.financial_class,p.reported_status,p.paid_at
           from allocation_claims a join payment_claims p
             on p.worker_id=a.worker_id and p.id=a.payment_claim_id
           where a.worker_id=%s""", (worker,)).fetchall():
        detail[str(p[1])].append({'allocation_id': str(p[0]), 'id': str(p[2]),
                                  'allocated_paise': int(p[3]), 'method': p[4],
                                  'claim_kind': p[5], 'financial_class': p[6],
                                  'status': p[7], 'paid_at': p[8].isoformat() if p[8] else None})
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
    if any(s in q for s in ('largest expense', 'biggest expense', 'அதிக செலவு')):
        largest = max(data['expenses'], key=lambda x: x['amount_paise'] or 0, default=None)
        response = (f"Largest recorded expense: {money(largest['amount_paise'])} ({largest.get('description') or largest.get('category') or 'expense'})." if largest else 'No expenses are recorded for this period.')
        ids = [largest['id']] if largest else []
    elif any(s in q for s in ('compare', 'last month', 'previous month', 'ஒப்பிடு')):
        months = data['months']
        if len(months) >= 2:
            latest, previous = months[-1], months[-2]
            delta = latest['received_paise'] - previous['received_paise']
            response = f"Recorded receipts in {latest['month']}: {money(latest['received_paise'])}; {previous['month']}: {money(previous['received_paise'])}. Difference: {money(delta)}."
            ids = latest['record_ids'] + previous['record_ids']
        else:
            response = 'Two recorded months are needed for a comparison. Missing months are not zero income.'
            ids = []
    elif any(s in q for s in ('owe', 'pending', 'due', 'பாக்கி', 'கடன்')):
        records = sorted(data['collections'], key=lambda r: r['pending_paise'] or 0, reverse=True)
        response = f"Recorded pending payments: {money(o['pending_paise'])} across {len(records)} work records."
        ids = [r['id'] for r in records]
    elif any(s in q for s in ('cash flow', 'cashflow', 'surplus', 'remaining', 'கையிருப்பு')):
        largest = max(data['expenses'], key=lambda x: x['amount_paise'] or 0, default=None)
        reason = f" Largest recorded expense: {money(largest['amount_paise'])}." if largest and 'why' in q else ''
        response = f"Recorded business cash flow: {money(o['net_business_cash_flow_paise'])}. After personal expenses: {money(o['recorded_remaining_cash_flow_paise'])}. Pending on selected work: {money(o['pending_paise'])}.{reason} Missing cash transactions may change this."
        ids = data['record_ids']
    elif any(s in q for s in ('spend', 'expense', 'செலவு')):
        response = f"Business expenses: {money(o['business_expenses_paise'])}; personal expenses: {money(o['personal_expenses_paise'])}."
        ids = data['record_ids']
    elif any(name.casefold() in q for name in data['occupations']):
        name, values = next((name, values) for name, values in data['occupations'].items() if name.casefold() in q)
        response = f"{name}: {money(values['received_paise'])} recorded receipts, {money(values['work_value_paise'])} work value and {money(values['pending_paise'])} pending."
        ids = values['record_ids']
    elif any(s in q for s in ('occupation', 'which work', 'வேலை')):
        ordered = sorted(data['occupations'].items(), key=lambda x: x[1]['received_paise'], reverse=True)
        response = 'Recorded receipts by occupation: ' + ', '.join(f"{k}: {money(v['received_paise'])}" for k,v in ordered) if ordered else 'No dated occupation income is recorded for this period.'
        ids = [i for _,v in ordered for i in v['record_ids']]
    elif any(s in q for s in ('missing', 'குறை')):
        response = ' '.join(data['missing_information']) or 'No specific missing records were detected; unrecorded activity cannot be assessed.'
        ids = []
    elif any(s in q for s in ('weak', 'lowest', 'season', 'குறைந்த மாதம்')):
        months = data['months']
        low = min(months, key=lambda m: m['received_paise']) if months else None
        response = f"Lowest recorded receipt month: {low['month']} ({money(low['received_paise'])}). Missing months are not zero income." if low else 'No dated monthly receipts are recorded.'
        ids = low['record_ids'] if low else []
    else:
        response = f"Recorded receipts for this period: {money(o['received_paise'])}. Work value: {money(o['work_value_paise'])}; pending: {money(o['pending_paise'])}."
        ids = data['record_ids']
    return {'answer': response, 'supporting_work_ids': ids[:30], 'period': data['period'],
            'limitations': data['missing_information'][:3]}
