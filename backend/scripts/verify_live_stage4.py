"""Exercise the running integration API over LAN with one revoked synthetic grant."""
import os
from urllib.parse import urlsplit

import httpx


def main() -> None:
    origin = os.environ.get('KANAKKU_REVIEWER_BASE_URL', '').rstrip('/')
    parsed = urlsplit(origin)
    if parsed.scheme != 'http' or parsed.hostname in ('localhost', '127.0.0.1', None) or parsed.port != 8015:
        raise SystemExit('Set KANAKKU_REVIEWER_BASE_URL to the integration LAN origin on port 8015.')
    with httpx.Client(base_url=origin, timeout=15) as client:
        sent = client.post('/api/v1/auth/code', json={'phone': '+919000000004'})
        sent.raise_for_status()
        verified = client.post('/api/v1/auth/verify', json={
            'challengeId': sent.json()['challengeId'], 'code': sent.json()['testCode'],
            'agreedToNotice': '2026-12-14', 'isAdult': True})
        verified.raise_for_status()
        headers = {'Authorization': 'Bearer ' + verified.json()['token']}
        body = {'recipient': 'Synthetic LAN reviewer', 'purpose': 'Integration verification',
                'sections': ['income_overview', 'seasonality'],
                'start': '2025-01-01', 'end': '2026-12-31',
                'expires_in_hours': 1, 'consent': True}
        created = client.post('/api/v1/stage4/grants', headers=headers, json=body)
        created.raise_for_status()
        grant = created.json()
        assert grant['url'].startswith(origin + '/api/v1/stage4/review/')
        path = urlsplit(grant['url']).path
        shared = client.get(path + '/data')
        shared.raise_for_status()
        sections = shared.json()['snapshot']['sections']
        assert [section['key'] for section in sections] == body['sections']
        assert '99,999.00' in str(sections)
        assert 'phone' not in str(sections).lower()
        pdf = client.get(path + '/pdf')
        pdf.raise_for_status()
        assert pdf.content.startswith(b'%PDF-')
        question = client.post(path + '/clarifications', json={'question': 'Which period is covered?'})
        question.raise_for_status()
        answer = client.post(f"/api/v1/stage4/clarifications/{question.json()['id']}/respond",
                             headers=headers, json={'response': 'The selected two-year recorded history.'})
        answer.raise_for_status()
        assert client.get(path + '/clarifications').json()[0]['status'] == 'ANSWERED'
        revoke = client.post(f"/api/v1/stage4/grants/{grant['id']}/revoke", headers=headers)
        revoke.raise_for_status()
        assert client.get(path + '/data').status_code == 404
        assert client.get(path + '/pdf').status_code == 404
        print('Live LAN Stage 4 grant, scoped data, PDF, clarification, response and revocation passed.')


if __name__ == '__main__':
    main()
