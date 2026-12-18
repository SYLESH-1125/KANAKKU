from datetime import UTC, datetime
from uuid import uuid4


def test_stage3_worker_scope_dated_receipts_and_report(client, log_in):
    owner = log_in('+919876543271')
    stream = client.post('/api/v1/stage1/income-streams',
                         json={'occupationCode': 'TAILOR', 'label': 'Tailoring'}, headers=owner)
    assert stream.status_code == 201, stream.text
    work_id, line_id, payment_id = uuid4(), uuid4(), uuid4()
    today = datetime.now(UTC).date().isoformat()
    saved = client.post('/api/v1/stage1/captures/work', headers=owner, json={
        'envelope': {'clientRequestId': str(uuid4()), 'sourceType': 'MANUAL',
                     'capturedAt': datetime.now(UTC).isoformat(),
                     'contentText': 'Tailoring job 1000, received 400 cash'},
        'incomeStreamId': stream.json()['id'], 'workEventId': str(work_id), 'workDate': today,
        'lineItems': [{'id': str(line_id), 'serviceLabel': 'Stitching',
                       'quantity': 1, 'agreedAmountPaise': 100000}],
        'payments': [{'id': str(payment_id), 'amountPaise': 40000,
                      'paymentMethod': 'CASH', 'paidAt': datetime.now(UTC).isoformat()}],
        'allocations': [{'paymentClaimId': str(payment_id), 'workLineItemId': str(line_id),
                         'allocatedPaise': 40000}],
    })
    assert saved.status_code == 201, saved.text
    path = f'/api/v1/stage3/intelligence?start={today}&end={today}'
    actual = client.get(path, headers=owner)
    assert actual.status_code == 200, actual.text
    data = actual.json()
    assert data['overview']['work_value_paise'] == 100000
    assert data['overview']['received_paise'] == 40000
    assert data['overview']['pending_paise'] == 60000
    assert data['reconciliation']['schema_version'] == 2
    assert len(data['collections']) == 1
    asked = client.post('/api/v1/stage3/ask', headers=owner,
                        json={'question': 'Who owes me money?', 'start': today, 'end': today})
    assert asked.status_code == 200, asked.text
    assert str(work_id) in asked.json()['supporting_work_ids']
    report = client.get(f'/api/v1/stage3/report?start={today}&end={today}', headers=owner)
    assert report.status_code == 200, report.text
    assert report.json()['intelligence']['overview'] == data['overview']
    bridge = client.get(f'/api/v1/stage3/snapshot?start={today}&end={today}', headers=owner)
    assert bridge.status_code == 200, bridge.text
    assert bridge.json()['snapshot_version'] == 'stage3-intelligence-v1'
    assert bridge.json()['intelligence']['overview'] == data['overview']
    projected = client.get(f'/api/v1/stage3/report/preview?start={today}&end={today}&sections=income_overview,monthly_income', headers=owner)
    assert projected.status_code == 200, projected.text
    assert [section['key'] for section in projected.json()['sections']] == ['income_overview', 'monthly_income']
    assert 'phone' not in str(projected.json()).lower()
    pdf = client.get(f'/api/v1/stage3/report/pdf?start={today}&end={today}&sections=income_overview', headers=owner)
    assert pdf.status_code == 200, pdf.text
    assert pdf.content.startswith(b'%PDF-')
    other = log_in('+919876543272')
    isolated = client.get(path, headers=other)
    assert isolated.status_code == 200, isolated.text
    assert isolated.json()['overview']['received_paise'] == 0
    assert isolated.json()['collections'] == []
    assert client.get(f'/api/v1/stage3/snapshot?start={today}&end={today}', headers=other).json()['intelligence']['overview']['received_paise'] == 0
