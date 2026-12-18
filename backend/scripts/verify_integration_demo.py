"""Read-only baseline and longitudinal verification for the isolated demo database."""
from datetime import date

from app.core.config import BACKEND_DIR, get_settings
from app.db.connection import open_pool
from app.services import financial_history, stage2, stage3


def main() -> None:
    settings = get_settings()
    if settings.local_database_dir.resolve() != (BACKEND_DIR / 'var' / 'integration-demo-postgres').resolve():
        raise SystemExit('Refusing to read outside the integration demo database.')
    expected = {'+919000000001': (525000, 465000, 60000),
                '+919000000002': (500000, 470000, 0),
                '+919000000003': (250000, 170000, 80000)}
    with open_pool(settings) as pool, pool.connection() as db:
        for phone, values in expected.items():
            worker = db.execute('select id from workers where phone=%s and demo_synthetic=true',
                                (phone,)).fetchone()[0]
            history = financial_history.list_history(db, worker)
            works = [r for r in history if r['kind'] == 'WORK' and r.get('status') != 'CANCELLED']
            actual = (sum(r.get('work_value_paise') or 0 for r in works),
                      sum(r.get('received_paise') or 0 for r in works),
                      sum(r.get('pending_paise') or 0 for r in works))
            if actual != values:
                raise AssertionError(f'{phone} baseline differs: {actual} vs {values}')
            profile = stage2.financial_profile_snapshot(db, worker)
            if profile['schema_version'] != 2:
                raise AssertionError('Stage 2 profile version differs')
            print(f'{phone}: work={actual[0]}, received={actual[1]}, pending={actual[2]} paise')
        nila = db.execute('select id from workers where phone=%s and demo_synthetic=true',
                          ('+919000000004',)).fetchone()[0]
        result = stage3.snapshot(db, nila, date(2025, 1, 1), date(2026, 12, 31))
        overview = result['overview']
        actual = (overview['work_count'], len(result['months']), overview['received_paise'],
                  overview['pending_paise'], overview['business_expenses_paise'],
                  overview['net_business_cash_flow_paise'])
        expected_nila = (66, 22, 9999900, 872100, 1181100, 8818800)
        if actual != expected_nila:
            raise AssertionError(f'Nila differs: {actual} vs {expected_nila}')
        print(f'Nila: {actual}; seasonal patterns={len(result["seasonality"]["observations"])}')


if __name__ == '__main__':
    main()
