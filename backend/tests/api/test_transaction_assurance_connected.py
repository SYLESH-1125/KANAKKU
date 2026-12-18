"""PostgreSQL-backed assurance invariants through authenticated APIs."""
from datetime import UTC, datetime
from uuid import uuid4


def _capture(client, headers, stream_id, *, reference: str, text: str):
    work_id, line_id, payment_id = uuid4(), uuid4(), uuid4()
    saved = client.post('/api/v1/stage1/captures/work', headers=headers, json={
        'envelope': {'clientRequestId': str(uuid4()), 'sourceType': 'MANUAL',
                     'capturedAt': datetime.now(UTC).isoformat(), 'contentText': text},
        'incomeStreamId': stream_id, 'workEventId': str(work_id),
        'workDate': datetime.now(UTC).date().isoformat(), 'completionStatus': 'COMPLETED',
        'lineItems': [{'id': str(line_id), 'serviceLabel': 'Stitching',
                       'quantity': 1, 'unitRatePaise': 100000, 'agreedAmountPaise': 100000}],
        'payments': [{'id': str(payment_id), 'amountPaise': 100000,
                      'paymentMethod': 'UPI', 'reference': reference,
                      'paidAt': datetime.now(UTC).isoformat()}],
        'allocations': [{'paymentClaimId': str(payment_id), 'workLineItemId': str(line_id),
                         'allocatedPaise': 100000}],
    })
    assert saved.status_code == 201, saved.text
    return str(work_id)


def test_reused_reference_reduces_assurance_without_changing_money(client, log_in):
    owner = log_in('+919876543294')
    stream = client.post('/api/v1/stage1/income-streams', headers=owner,
                         json={'occupationCode': 'TAILOR', 'label': 'Tailoring'})
    assert stream.status_code == 201, stream.text
    first = _capture(client, owner, stream.json()['id'], reference='reuse-123', text='Sensitive customer Nandhini phone 9000000000')
    today = datetime.now(UTC).date().isoformat()
    path = f'/api/v1/transaction-assessment/work/{first}'
    before = client.get(path, headers=owner).json()
    baseline = client.get(f'/api/v1/stage3/intelligence?start={today}&end={today}', headers=owner).json()['overview']
    second = _capture(client, owner, stream.json()['id'], reference='reuse-123', text='Second distinct work')
    after = client.get(path, headers=owner).json()
    assert before['assurance_score'] is not None
    assert after['assurance_score'] is not None
    assert after['assurance_score'] < before['assurance_score']
    assert next(c for c in after['checks'] if c['id'] == 'reference')['status'] in ('MISSING', 'CONFLICT')
    financial = client.get(f'/api/v1/stage3/intelligence?start={today}&end={today}', headers=owner).json()['overview']
    assert financial['received_paise'] == baseline['received_paise'] + 100000
    assert client.get(path, headers=owner).json()['assurance_score'] == after['assurance_score']
    other = log_in('+919876543295')
    assert client.get(path, headers=other).status_code == 404
    assert client.get(f'/api/v1/transaction-assessment/work/{second}', headers=other).status_code == 404


def test_transaction_documentation_report_excludes_private_content(client, log_in):
    owner = log_in('+919876543296')
    other = log_in('+919876543297')
    stream = client.post('/api/v1/stage1/income-streams', headers=owner,
                         json={'occupationCode': 'TAILOR', 'label': 'Tailoring'})
    assert stream.status_code == 201, stream.text
    work_id = _capture(client, owner, stream.json()['id'], reference='privacy-123',
                       text='Customer secretname phone 9000000000 raw private message')
    today = datetime.now(UTC).date().isoformat()
    preview_path = f'/api/v1/stage3/report/preview?start={today}&end={today}&sections=transaction_documentation'
    preview = client.get(preview_path, headers=owner)
    assert preview.status_code == 200, preview.text
    payload = preview.json()
    assert payload['sections'][0]['key'] == 'transaction_documentation'
    assert work_id[:8] in str(payload)
    assert 'secretname' not in str(payload).lower()
    assert '9000000000' not in str(payload)
    isolated = client.get(preview_path, headers=other)
    assert isolated.status_code == 200, isolated.text
    assert work_id not in str(isolated.json())
    assert 'secretname' not in str(isolated.json()).lower()
