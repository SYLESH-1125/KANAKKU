"""Print reproducible assurance results from the isolated persisted demo."""
from app.core.config import get_settings
from app.db.connection import open_pool
from app.services.transaction_assessment import assess_work
from scripts.seed_analysis_demo import CASES, PHONE, allowed, stable


def main() -> None:
    settings = get_settings()
    if not allowed(settings):
        raise SystemExit('Analysis verification requires the isolated integration demo database.')
    with open_pool(settings) as pool, pool.connection() as db:
        row = db.execute('select id from workers where phone=%s and demo_synthetic=true',
                         (PHONE,)).fetchone()
        if row is None:
            raise SystemExit('Analysis Demo worker has not been seeded.')
        worker = row[0]
        total = db.execute('''select count(*),coalesce(sum(l.agreed_amount_paise),0)
            from work_events w join work_line_items l on l.worker_id=w.worker_id
              and l.work_event_id=w.id where w.worker_id=%s''', (worker,)).fetchone()
        if total[0] != 13:
            raise AssertionError(f'Expected 13 persisted work records, got {total[0]}')
        print(f'Analysis Demo: {total[0]} work records; recorded work INR {total[1]/100:.2f}')
        print('Scenario | Score | P earned/applicable | A earned/applicable | E earned/applicable | Missing/conflict')
        for key, *_ in CASES:
            result = assess_work(db, worker, stable(f'{key}:work'))
            if result is None or len(result['checks']) != 12:
                raise AssertionError(f'Assessment missing for {key}')
            expected = (round(100 * result['earned_points'] / result['applicable_points'])
                        if result['assessment_coverage'] >= .5 else None)
            if result['assurance_score'] != expected:
                raise AssertionError(f'Non-reproducible score for {key}')
            dimensions = ' | '.join(f'{d["earned_points"]:g}/{d["applicable_points"]}'
                                    for d in result['dimensions'])
            missing = ', '.join(c['id'] for c in result['checks']
                                if c['status'] in ('MISSING', 'CONFLICT')) or 'none'
            print(f'{key} | {result["assurance_score"]} | {dimensions} | {missing}')


if __name__ == '__main__':
    main()
