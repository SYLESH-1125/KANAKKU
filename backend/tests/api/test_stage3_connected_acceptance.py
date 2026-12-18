"""Connected Stage 1–3 Nila journey in the disposable test database."""
from datetime import UTC, datetime
from uuid import uuid4

import pypdfium2

from app.services import stage2


def test_divya_capture_evidence_settlement_expense_and_passport(client, db, log_in):
    auth = log_in('+919876543291')
    today = datetime.now(UTC).date().isoformat()
    stamp = datetime.now(UTC).isoformat()
    stream = client.post('/api/v1/stage1/income-streams', headers=auth,
                         json={'occupationCode': 'TAILOR', 'label': 'Nila tailoring'})
    assert stream.status_code == 201, stream.text
    work_id, line_id, cash_id, upi_id = (uuid4() for _ in range(4))
    envelope = lambda: {'clientRequestId': str(uuid4()), 'sourceType': 'MANUAL',
                        'capturedAt': stamp, 'contentText': 'Nila synthetic acceptance'}
    captured = client.post('/api/v1/stage1/captures/work', headers=auth, json={
        'envelope': envelope(), 'incomeStreamId': stream.json()['id'],
        'workEventId': str(work_id), 'workDate': today, 'completionStatus': 'COMPLETED',
        'counterparty': {'displayName': 'Divya'},
        'lineItems': [{'id': str(line_id), 'serviceLabel': 'Tailoring',
                       'quantity': 1, 'agreedAmountPaise': 100000}],
        'payments': [{'id': str(cash_id), 'amountPaise': 40000,
                      'paymentMethod': 'CASH', 'paidAt': stamp},
                     {'id': str(upi_id), 'amountPaise': 20000,
                      'paymentMethod': 'UPI', 'paidAt': stamp}],
        'allocations': [{'paymentClaimId': str(cash_id), 'workLineItemId': str(line_id),
                         'allocatedPaise': 40000},
                        {'paymentClaimId': str(upi_id), 'workLineItemId': str(line_id),
                         'allocatedPaise': 20000}],
    })
    assert captured.status_code == 201, captured.text
    history = client.get('/api/v1/stage1/history', headers=auth)
    assert history.status_code == 200
    assert (history.json()[0]['work_value_paise'], history.json()[0]['received_paise'],
            history.json()[0]['pending_paise']) == (100000, 60000, 40000)
    for _ in range(10):
        if not stage2.process_one(db, client.app.state.settings.files_dir):
            break
    profile = client.get('/api/v1/stage2/financial-profile', headers=auth)
    assert profile.status_code == 200, profile.text
    assert profile.json()['schema_version'] == 2
    assert profile.json()['work_value_known_paise'] == 100000
    assert profile.json()['reported_received_paise'] == 60000
    path = f'/api/v1/stage3/intelligence?start={today}&end={today}'
    initial = client.get(path, headers=auth).json()['overview']
    assert (initial['work_value_paise'], initial['received_paise'],
            initial['pending_paise']) == (100000, 60000, 40000)
    stage4 = '/api/v1/stage4'
    older_body = {'recipient': 'Synthetic reviewer', 'purpose': 'Rehearsal',
                  'sections': ['income_overview'], 'start': today, 'end': today,
                  'expires_in_hours': 24, 'consent': True}
    older = client.post(stage4 + '/grants', headers=auth, json=older_body)
    assert older.status_code == 200, older.text
    older_snapshot = client.get(stage4 + f"/review/{older.json()['token']}/data").json()['snapshot']
    evidence = client.post('/api/v1/stage1/evidence', headers=auth,
        data={'target_type': 'PAYMENT_CLAIM', 'target_id': str(upi_id),
              'claim_version': '1', 'assertion': 'Synthetic supporting receipt'},
        files={'file': ('divya.png', b'\x89PNG\r\n\x1a\nsynthetic', 'image/png')})
    assert evidence.status_code == 200, evidence.text
    assert client.get(path, headers=auth).json()['overview'] == initial
    settlement = client.post(f'/api/v1/stage1/work-events/{work_id}/payments', headers=auth,
        json={'envelope': envelope(),
              'payment': {'id': str(uuid4()), 'amountPaise': 40000,
                          'paymentMethod': 'UPI', 'paidAt': stamp},
              'allocatedPaise': 40000, 'workLineItemId': str(line_id)})
    assert settlement.status_code == 201, settlement.text
    expense = client.post('/api/v1/stage1/captures/expense', headers=auth,
        json={'envelope': envelope(), 'amountPaise': 15000,
              'category': 'BUSINESS_EXPENSE', 'description': 'Tailoring materials',
              'paidAt': stamp})
    assert expense.status_code == 201, expense.text
    final = client.get(path, headers=auth)
    assert final.status_code == 200, final.text
    overview = final.json()['overview']
    assert (overview['work_value_paise'], overview['received_paise'],
            overview['pending_paise'], overview['business_expenses_paise'],
            overview['net_business_cash_flow_paise']) == (100000, 100000, 0, 15000, 85000)
    assert client.get(stage4 + f"/review/{older.json()['token']}/data").json()['snapshot'] == older_snapshot
    asked = client.post('/api/v1/stage3/ask', headers=auth,
                        json={'question': 'What is my recorded surplus after expenses?',
                              'start': today, 'end': today})
    assert asked.status_code == 200, asked.text
    assert '₹1,000.00' in asked.json()['answer'] or '₹850.00' in asked.json()['answer']
    pdf = client.get(f'/api/v1/stage3/report/pdf?start={today}&end={today}&sections=income_overview,expenses,cash_flow',
                     headers=auth)
    assert pdf.status_code == 200 and pdf.content.startswith(b'%PDF-')
    doc = pypdfium2.PdfDocument(pdf.content)
    text = '\n'.join(page.get_textpage().get_text_range() for page in doc)
    assert '1,000.00' in text and '850.00' in text and '150.00' in text
    assert 'Divya' not in text
    print('SESSIONS_BEFORE_PREVIEW', db.execute('select count(*) from sessions').fetchone()[0],
          client.get('/api/v1/account/profile', headers=auth).status_code)
    preview = client.get(stage4 + f'/passport/preview?start={today}&end={today}&sections=income_overview,expenses,cash_flow',
                         headers=auth)
    assert preview.status_code == 200, preview.text
    assert '850.00' in str(preview.json())
    assert 'Divya' not in str(preview.json())
    graph_preview = client.get(
        stage4 + f'/passport/preview?start={today}&end={today}&sections=trustgraph_summary',
        headers=auth)
    assert graph_preview.status_code == 200, graph_preview.text
    graph_rows = graph_preview.json()['sections'][0]['rows']
    assert graph_rows[0] == ['Current work assessed', '1 of 1 selected work records']
    assert 'Divya' not in str(graph_rows)
    made = client.post(stage4 + '/grants', headers=auth, json={**older_body,
        'sections': ['income_overview', 'expenses', 'cash_flow']})
    assert made.status_code == 200, made.text
    link = made.json()['token']
    reviewer = client.get(stage4 + f'/review/{link}/data')
    assert reviewer.status_code == 200
    assert [s['key'] for s in reviewer.json()['snapshot']['sections']] == [
        'income_overview', 'expenses', 'cash_flow']
    question = client.post(stage4 + f'/review/{link}/clarifications',
                           json={'question': 'How was the expense recorded?'})
    assert question.status_code == 200, question.text
    assert len(client.get(stage4 + '/clarifications', headers=auth).json()) == 1
    replied = client.post(stage4 + f"/clarifications/{question.json()['id']}/respond",
                          headers=auth, json={'response': 'From a recorded materials expense.'})
    assert replied.status_code == 200, replied.text
    assert client.get(stage4 + f'/review/{link}/clarifications').json()[0]['status'] == 'ANSWERED'
    assert client.post(stage4 + f"/grants/{made.json()['id']}/revoke", headers=auth).status_code == 200
    assert client.get(stage4 + f'/review/{link}/data').status_code == 404
    assert client.get(stage4 + f'/review/{link}/pdf').status_code == 404
