"""Idempotently seed only Nila in an isolated development database."""
from uuid import NAMESPACE_DNS, uuid5

from fastapi.testclient import TestClient
from psycopg.types.json import Jsonb

from app.core.config import BACKEND_DIR, get_settings
from app.main import create_app
from scripts.stage3_synthetic_history import fixture

PHONE = '+919000000004'


def stable(value: str) -> str:
    return str(uuid5(NAMESPACE_DNS, 'kanakku-stage3-live-' + value))


def main() -> None:
    settings = get_settings()
    allowed = (BACKEND_DIR / 'var' / 'integration-demo-postgres').resolve()
    if not settings.demo_enabled or settings.local_database_dir.resolve() != allowed:
        raise SystemExit('Refusing to seed outside the explicit integration demo database in demo mode.')
    with TestClient(create_app()) as client:
        with client.app.state.pool.connection() as db:
            existing = db.execute('select id from workers where phone=%s', (PHONE,)).fetchone()
            if existing and db.execute('select count(*) from work_events where worker_id=%s', (existing[0],)).fetchone()[0]:
                print('Nila longitudinal demo already exists; no records changed.')
                return
        sent = client.post('/api/v1/auth/code', json={'phone': PHONE})
        if sent.status_code != 200:
            raise RuntimeError(sent.text)
        login = client.post('/api/v1/auth/verify', json={
            'challengeId': sent.json()['challengeId'], 'code': sent.json()['testCode'],
            'agreedToNotice': '2026-12-14', 'isAdult': True})
        if login.status_code != 200:
            raise RuntimeError(login.text)
        headers = {'Authorization': 'Bearer ' + login.json()['token']}
        worker = login.json()['workerId']
        with client.app.state.pool.connection() as db:
            db.execute('update workers set profile=%s, profile_updated_at=now(), demo_synthetic=true where id=%s',
                       (Jsonb({'name': 'Nila', 'state': 'Tamil Nadu',
                               'occupations': ['TAILOR', 'TUTOR', 'DELIVERY']}), worker))
        streams = {}
        for name, code in [('TAILORING', 'TAILOR'), ('TUITION', 'TUTOR'), ('DELIVERY', 'DELIVERY')]:
            response = client.post('/api/v1/stage1/income-streams', headers=headers,
                                   json={'occupationCode': code, 'label': name})
            if response.status_code != 201:
                raise RuntimeError(response.text)
            streams[name] = response.json()['id']
        for row in fixture()['history']:
            stamp = row['activity_date'] + 'T12:00:00+00:00'
            envelope = {'clientRequestId': stable(row['id']), 'sourceType': 'MANUAL',
                        'capturedAt': stamp, 'contentText': 'Clearly synthetic Stage 3 longitudinal demo'}
            if row['kind'] == 'WORK':
                amount = min(row['received_paise'], row['work_value_paise']-row['deductions_paise'])
                line = stable(row['id'] + '-line')
                payment = stable(row['id'] + '-payment')
                payload = {'envelope': envelope, 'incomeStreamId': streams[row['occupation']],
                           'workEventId': row['id'], 'workDate': row['activity_date'],
                           'completionStatus': 'COMPLETED',
                           'lineItems': [{'id': line, 'serviceLabel': 'Synthetic work',
                                          'quantity': 1, 'agreedAmountPaise': row['work_value_paise']}],
                           'payments': [{'id': payment, 'amountPaise': amount,
                                         'paymentMethod': {'TAILORING':'UPI','TUITION':'CASH','DELIVERY':'BANK'}[row['occupation']],
                                         'paidAt': stamp}],
                           'allocations': [{'id': stable(row['id']+'-allocation'),
                                            'paymentClaimId': payment, 'workLineItemId': line,
                                            'allocatedPaise': amount}]}
                if row['occupation'] == 'DELIVERY':
                    payload['platformSettlement'] = {
                        'baseEarningsPaise': row['work_value_paise'], 'incentivesPaise': 0,
                        'grossEarningsPaise': row['work_value_paise'],
                        'deductionsPaise': row['deductions_paise'],
                        'netSettlementPaise': row['work_value_paise']-row['deductions_paise']}
                path = '/api/v1/stage1/captures/work'
            elif row['kind'] == 'EXPENSE':
                payload = {'envelope': envelope, 'amountPaise': row['amount_paise'],
                           'category': row['category'], 'description': 'Synthetic expense',
                           'paidAt': stamp}
                path = '/api/v1/stage1/captures/expense'
            else:
                payload = {'envelope': envelope, 'direction': 'IN',
                           'amountPaise': row['amount_paise'], 'category': 'OWN_TRANSFER',
                           'description': 'Synthetic excluded transfer', 'occurredAt': stamp}
                path = '/api/v1/stage1/captures/movement'
            result = client.post(path, headers=headers, json=payload)
            if result.status_code != 201:
                raise RuntimeError(f'{row["id"]}: {result.text}')
        result = client.get('/api/v1/stage3/intelligence?start=2025-01-01&end=2026-12-31', headers=headers)
        if result.status_code != 200:
            raise RuntimeError(result.text)
        overview = result.json()['overview']
        assert (overview['work_count'], overview['received_paise'], overview['pending_paise'],
                overview['business_expenses_paise'], overview['net_business_cash_flow_paise']) == (
                    66, 9999900, 872100, 1181100, 8818800)
        print('Nila demo ready: 66 work entries, 22 recorded months, INR 99,999 received, INR 8,721 pending.')


if __name__ == '__main__':
    main()
