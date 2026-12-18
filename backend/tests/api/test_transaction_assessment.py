from datetime import UTC, datetime
from uuid import uuid4


def test_worker_scoped_transaction_assurance_and_financial_invariance(client, log_in):
    owner = log_in('+919876543291')
    other = log_in('+919876543292')
    stream = client.post('/api/v1/stage1/income-streams', headers=owner,
                         json={'occupationCode': 'TAILOR', 'label': 'Tailoring'})
    assert stream.status_code == 201, stream.text
    work_id, line_id, payment_id = uuid4(), uuid4(), uuid4()
    today = datetime.now(UTC).date().isoformat()
    captured = client.post('/api/v1/stage1/captures/work', headers=owner, json={
        'envelope': {'clientRequestId': str(uuid4()), 'sourceType': 'MANUAL',
                     'capturedAt': datetime.now(UTC).isoformat(), 'contentText': 'Tailoring order'},
        'incomeStreamId': stream.json()['id'], 'workEventId': str(work_id), 'workDate': today,
        'completionStatus': 'COMPLETED',
        'lineItems': [{'id': str(line_id), 'serviceLabel': 'Stitching', 'quantity': 2,
                       'unitRatePaise': 50000, 'agreedAmountPaise': 100000}],
        'payments': [{'id': str(payment_id), 'amountPaise': 40000, 'paymentMethod': 'CASH',
                      'paidAt': datetime.now(UTC).isoformat()}],
        'allocations': [{'paymentClaimId': str(payment_id), 'workLineItemId': str(line_id),
                         'allocatedPaise': 40000}],
    })
    assert captured.status_code == 201, captured.text
    before = client.get(f'/api/v1/stage3/intelligence?start={today}&end={today}', headers=owner).json()['overview']
    path = f'/api/v1/transaction-assessment/work/{work_id}'
    response = client.get(path, headers=owner)
    assert response.status_code == 200, response.text
    data = response.json()
    assert data['rubric_version'] == 'TRANSACTION_ASSURANCE_V1'
    assert len(data['checks']) == 12
    assert data['applicable_points'] <= 100
    assert data['assessment_coverage'] <= 1
    assert sum(c['weight'] for c in data['checks'] if c['status'] != 'NOT_APPLICABLE') == data['applicable_points']
    assert sum(c['earned_points'] for c in data['checks']) == data['earned_points']
    if data['assurance_score'] is not None:
        assert data['assurance_score'] == round(100 * data['earned_points'] / data['applicable_points'])
    assert data['assurance_score'] == client.get(path, headers=owner).json()['assurance_score']
    assert next(c for c in data['checks'] if c['id'] == 'customer')['status'] == 'MISSING'
    assert next(c for c in data['checks'] if c['id'] == 'allocation')['status'] == 'PARTIAL'
    assert next(c for c in data['checks'] if c['id'] == 'receipt_ocr')['status'] == 'MISSING'
    assert next(c for c in data['checks'] if c['id'] == 'resolution')['status'] == 'NOT_APPLICABLE'
    assert client.get(path, headers=other).status_code == 404
    assert client.get('/api/v1/transaction-assessment/work-summaries', headers=other).json()['items'] == []
    summaries = client.get('/api/v1/transaction-assessment/work-summaries', headers=owner)
    assert summaries.status_code == 200, summaries.text
    assert summaries.json()['items'][0]['work_id'] == str(work_id)
    after = client.get(f'/api/v1/stage3/intelligence?start={today}&end={today}', headers=owner).json()['overview']
    assert before == after


def test_delivery_customer_confirmation_is_not_applicable(client, log_in):
    owner = log_in('+919876543293')
    stream = client.post('/api/v1/stage1/income-streams', headers=owner,
                         json={'occupationCode': 'DELIVERY', 'label': 'Delivery'})
    assert stream.status_code == 201, stream.text
    work_id = uuid4()
    captured = client.post('/api/v1/stage1/captures/work', headers=owner, json={
        'envelope': {'clientRequestId': str(uuid4()), 'sourceType': 'MANUAL',
                     'capturedAt': datetime.now(UTC).isoformat(), 'contentText': 'Delivery work'},
        'incomeStreamId': stream.json()['id'], 'workEventId': str(work_id),
        'workDate': datetime.now(UTC).date().isoformat(),
        'lineItems': [{'serviceLabel': 'Delivery', 'agreedAmountPaise': 10000}],
    })
    assert captured.status_code == 201, captured.text
    data = client.get(f'/api/v1/transaction-assessment/work/{work_id}', headers=owner).json()
    assert next(c for c in data['checks'] if c['id'] == 'customer')['status'] == 'NOT_APPLICABLE'
    assert data['assurance_score'] is None
