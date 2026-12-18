"""Persist the isolated longitudinal fixture through authenticated Stage 1 captures."""
import json
from uuid import NAMESPACE_DNS, uuid5

from scripts.stage3_synthetic_history import fixture


def _id(key):
    return str(uuid5(NAMESPACE_DNS, 'stage3-persist-' + key))


def test_two_year_fixture_through_postgres_and_stage3_api(client, log_in):
    auth = log_in('+919876543281')
    source = fixture()
    streams = {}
    first_capture = None
    for occupation, code in [('TAILORING', 'TAILOR'), ('TUITION', 'TUTOR'), ('DELIVERY', 'DELIVERY')]:
        response = client.post('/api/v1/stage1/income-streams', headers=auth,
                               json={'occupationCode': code, 'label': occupation})
        assert response.status_code == 201, response.text
        streams[occupation] = response.json()['id']
    for row in source['history']:
        stamp = row['activity_date'] + 'T12:00:00+00:00'
        envelope = {'clientRequestId': _id(row['id']), 'sourceType': 'MANUAL',
                    'capturedAt': stamp, 'contentText': 'Isolated Stage 3 synthetic fixture'}
        if row['kind'] == 'WORK':
            payment = source['payments'][row['id']][0]
            paid = min(payment['allocated_paise'], row['work_value_paise'] - row['deductions_paise'])
            line_id = _id(row['id'] + '-line')
            payload = {'envelope': envelope, 'incomeStreamId': streams[row['occupation']],
                       'workEventId': row['id'], 'workDate': row['activity_date'],
                       'completionStatus': 'COMPLETED',
                       'lineItems': [{'id': line_id, 'serviceLabel': 'Synthetic work',
                                      'quantity': 1, 'agreedAmountPaise': row['work_value_paise']}],
                       'payments': [{'id': payment['id'], 'amountPaise': paid,
                                     'paymentMethod': payment['method'].replace('BANK_TRANSFER', 'BANK'),
                                     'paidAt': stamp}],
                       'allocations': [{'id': _id(row['id'] + '-allocation'),
                                        'paymentClaimId': payment['id'], 'workLineItemId': line_id,
                                        'allocatedPaise': paid}],
                       'platformSettlement': ({'baseEarningsPaise': row['work_value_paise'],
                                              'incentivesPaise': 0, 'grossEarningsPaise': row['work_value_paise'],
                                              'deductionsPaise': row['deductions_paise'],
                                              'netSettlementPaise': row['work_value_paise']-row['deductions_paise']}
                                             if row['occupation'] == 'DELIVERY' else None)}
            path = '/api/v1/stage1/captures/work'
        elif row['kind'] == 'EXPENSE':
            payload = {'envelope': envelope, 'amountPaise': row['amount_paise'],
                       'category': row['category'], 'description': 'Synthetic recorded expense',
                       'paidAt': stamp}
            path = '/api/v1/stage1/captures/expense'
        else:
            payload = {'envelope': envelope, 'direction': 'IN', 'amountPaise': row['amount_paise'],
                       'category': 'OWN_TRANSFER', 'description': 'Synthetic internal transfer',
                       'occurredAt': stamp}
            path = '/api/v1/stage1/captures/movement'
        response = client.post(path, headers=auth, json=payload)
        assert response.status_code == 201, (row['id'], response.text)
        if first_capture is None:
            first_capture = (path, payload)
    repeat = client.post(first_capture[0], headers=auth, json=first_capture[1])
    assert repeat.status_code == 201, repeat.text
    response = client.get('/api/v1/stage3/intelligence?start=2025-01-01&end=2026-12-31', headers=auth)
    assert response.status_code == 200, response.text
    data = response.json()
    assert len(data['months']) == 22
    assert data['overview']['work_count'] == 66
    assert len(data['collections']) > 0
    assert data['seasonality']['supported']
    assert data['overview']['received_paise'] > data['overview']['business_expenses_paise']
    assert data['overview']['platform_deductions_paise'] == 22 * 8000
    assert sum(data['payment_methods'].values()) == data['overview']['received_paise']
    assert '2025-07' not in {m['month'] for m in data['months']}
    assert '2026-02' not in {m['month'] for m in data['months']}
    question = client.post('/api/v1/stage3/ask', headers=auth,
                           json={'question': 'Who owes me money?', 'start': '2025-01-01',
                                 'end': '2026-12-31', 'use_ai': False})
    assert question.status_code == 200, question.text
    assert question.json()['supporting_work_ids']
    assert '₹8,721.00' in question.json()['answer']
    for prompt, expected in [
        ('How much did I receive this month?', 'Recorded receipts'),
        ('Which occupation earned more?', 'Recorded receipts by occupation'),
        ('What were my business expenses?', 'Business expenses'),
        ('Which historical months were weaker?', 'Lowest recorded receipt month'),
        ('எனக்கு எவ்வளவு பாக்கி?', '₹8,721.00'),
    ]:
        reply = client.post('/api/v1/stage3/ask', headers=auth,
                            json={'question': prompt, 'start': '2025-01-01', 'end': '2026-12-31'})
        assert reply.status_code == 200, reply.text
        assert expected in reply.json()['answer'], (prompt, reply.json())
    print('STAGE3_PERSISTED_DEMO=' + json.dumps({
        'overview': data['overview'], 'payment_methods': data['payment_methods'],
        'seasonality': data['seasonality'], 'occupation_count': len(data['occupations']),
        'recorded_months': len(data['months']), 'assistant_answer': question.json()['answer']}))
