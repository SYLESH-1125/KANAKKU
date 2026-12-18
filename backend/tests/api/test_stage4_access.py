from datetime import UTC, date, datetime
from uuid import uuid4

from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.main import create_app


def test_stage4_grant_snapshot_scope_revoke_and_clarification(client, log_in):
    owner = log_in('+919876543281')
    other = log_in('+919876543282')
    today = date.today().isoformat()
    base = '/api/v1/stage4'
    body = {'recipient': 'Synthetic reviewer', 'purpose': 'Demo financial review',
            'sections': ['income_overview'], 'start': today, 'end': today,
            'expires_in_hours': 24, 'consent': True}
    denied = client.post(base + '/grants', headers=owner, json={**body, 'consent': False})
    assert denied.status_code == 422
    made = client.post(base + '/grants', headers=owner, json=body)
    assert made.status_code == 200, made.text
    grant = made.json()
    token = grant['token']
    assert token not in str(client.get(base + '/grants', headers=owner).json())
    assert client.get(base + '/grants', headers=other).json() == []
    assert client.post(base + f"/grants/{grant['id']}/revoke", headers=other).status_code == 404
    review = client.get(base + f'/review/{token}/data')
    assert review.status_code == 200, review.text
    assert [s['key'] for s in review.json()['snapshot']['sections']] == ['income_overview']
    assert review.headers['cache-control'].startswith('no-store')
    assert 'phone' not in str(review.json()).lower()
    pdf = client.get(base + f'/review/{token}/pdf')
    assert pdf.status_code == 200 and pdf.content.startswith(b'%PDF-')
    question = client.post(base + f'/review/{token}/clarifications', json={'question': 'How was this recorded?'})
    assert question.status_code == 200, question.text
    inbox = client.get(base + '/clarifications', headers=owner)
    assert len(inbox.json()) == 1
    assert client.get(base + '/clarifications', headers=other).json() == []
    answer = client.post(base + f"/clarifications/{question.json()['id']}/respond",
                         headers=owner, json={'response': 'From my work records.'})
    assert answer.status_code == 200, answer.text
    assert client.get(base + f'/review/{token}/clarifications').json()[0]['response'] == 'From my work records.'
    assert client.post(base + f"/grants/{grant['id']}/revoke", headers=owner).status_code == 200
    assert client.get(base + f'/review/{token}/data').status_code == 404
    assert client.get(base + f'/review/{token}/pdf').status_code == 404
    assert client.get(base + f'/review/{token}/clarifications').status_code == 404


def test_stage4_expiry_household_and_preparation(client, log_in, db):
    owner = log_in('+919876543283')
    today = date.today().isoformat()
    base = '/api/v1/stage4'
    body = {'recipient': 'Synthetic reviewer', 'purpose': 'Demo', 'sections': ['income_overview'],
            'start': today, 'end': today, 'expires_in_hours': 1, 'consent': True}
    household = client.post(base + '/grants', headers=owner,
                            json={**body, 'sections': ['authorized_household_summary']})
    assert household.status_code == 403
    made = client.post(base + '/grants', headers=owner, json=body).json()
    db.execute("update stage4_grants set created_at=now()-interval '2 hours', expires_at=now()-interval '1 second' where id=%s", (made['id'],))
    assert client.get(base + f"/review/{made['token']}/data").status_code == 404
    saved = client.put(base + '/preparations/pmmy', headers=owner,
                       json={'saved': True, 'documents_ready': ['Identity document'],
                             'worker_reported_submission': True})
    assert saved.status_code == 200, saved.text
    assert saved.json()['status_source'] == 'WORKER_REPORTED'
    assert client.get(base + '/preparations', headers=owner).json()[0]['saved'] is True


def test_stage4_grant_does_not_expand_when_new_work_is_recorded(client, log_in):
    owner = log_in('+919876543284')
    today = date.today().isoformat()
    base = '/api/v1/stage4'
    body = {'recipient': 'Synthetic reviewer', 'purpose': 'Demo', 'sections': ['income_overview'],
            'start': today, 'end': today, 'expires_in_hours': 24, 'consent': True}
    created = client.post(base + '/grants', headers=owner, json=body).json()
    original = client.get(base + f"/review/{created['token']}/data").json()['snapshot']
    stream = client.post('/api/v1/stage1/income-streams', headers=owner,
                         json={'occupationCode': 'TAILOR', 'label': 'Tailoring'}).json()
    work_id, line_id = uuid4(), uuid4()
    captured = client.post('/api/v1/stage1/captures/work', headers=owner, json={
        'envelope': {'clientRequestId': str(uuid4()), 'sourceType': 'MANUAL',
                     'capturedAt': datetime.now(UTC).isoformat(), 'contentText': 'Stitching job 1000'},
        'incomeStreamId': stream['id'], 'workEventId': str(work_id), 'workDate': today,
        'lineItems': [{'id': str(line_id), 'serviceLabel': 'Stitching',
                       'quantity': 1, 'agreedAmountPaise': 100000}],
    })
    assert captured.status_code == 201, captured.text
    fresh = client.get(base + f'/passport/preview?start={today}&end={today}&sections=income_overview', headers=owner).json()
    assert fresh != original
    shared = client.get(base + f"/review/{created['token']}/data").json()['snapshot']
    assert shared == original


def test_stage4_grant_clarification_and_revoke_survive_app_restart(client, log_in):
    owner = log_in('+919876543285')
    today = date.today().isoformat()
    body = {'recipient': 'Synthetic reviewer', 'purpose': 'Restart check',
            'sections': ['income_overview'], 'start': today, 'end': today,
            'expires_in_hours': 24, 'consent': True}
    made = client.post('/api/v1/stage4/grants', headers=owner, json=body)
    assert made.status_code == 200, made.text
    grant = made.json()
    with TestClient(create_app()) as restarted:
        link = f"/api/v1/stage4/review/{grant['token']}"
        assert restarted.get(link + '/data').status_code == 200
        asked = restarted.post(link + '/clarifications', json={'question': 'Explain the record.'})
        assert asked.status_code == 200, asked.text
        assert restarted.get('/api/v1/stage4/clarifications', headers=owner).json()[0]['status'] == 'PENDING'
        revoked = restarted.post(f"/api/v1/stage4/grants/{grant['id']}/revoke", headers=owner)
        assert revoked.status_code == 200, revoked.text
    assert client.get(f"/api/v1/stage4/review/{grant['token']}/data").status_code == 404


def test_reviewer_link_uses_configured_lan_origin(client, log_in):
    owner = log_in('+919876543286')
    settings = get_settings()
    previous = settings.reviewer_base_url
    settings.reviewer_base_url = 'http://10.6.131.62:8015'
    try:
        today = date.today().isoformat()
        created = client.post('/api/v1/stage4/grants', headers=owner, json={
            'recipient': 'Synthetic reviewer', 'purpose': 'LAN demonstration',
            'sections': ['income_overview'], 'start': today, 'end': today,
            'expires_in_hours': 24, 'consent': True})
        assert created.status_code == 200, created.text
        assert created.json()['url'].startswith('http://10.6.131.62:8015/api/v1/stage4/review/')
        assert 'localhost' not in created.json()['url']
    finally:
        settings.reviewer_base_url = previous
