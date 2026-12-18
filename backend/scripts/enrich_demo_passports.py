"""Fill only the four known synthetic expense dates from their capture records."""
from app.core.config import BACKEND_DIR, get_settings
from app.db.connection import open_pool

EXPECTED = {
    '+919000000001': [('Synthetic thread purchase', 'MATERIALS', 30_000)],
    '+919000000002': [('Synthetic fuel expense', 'FUEL', 60_000),
                      ('Synthetic maintenance expense', 'REPAIR', 25_000)],
    '+919000000003': [('Synthetic cattle feed', 'MATERIALS', 40_000)],
}


def main() -> None:
    settings = get_settings()
    expected_dir = (BACKEND_DIR / 'var' / 'integration-demo-postgres').resolve()
    if (not settings.demo_enabled or settings.database_url or
            settings.local_database_dir.resolve() != expected_dir):
        raise SystemExit('Refusing to change a database outside the isolated integration demo.')
    updated = 0
    with open_pool(settings) as pool, pool.connection() as db, db.transaction():
        for phone, expected in EXPECTED.items():
            for description, category, amount in expected:
                rows = db.execute('''select e.worker_id,e.id,e.category,e.amount_paise,
                                            e.paid_at,c.captured_at
                                     from expense_claims e
                                     join workers w on w.id=e.worker_id and w.demo_synthetic=true
                                     join capture_sessions c on c.worker_id=e.worker_id and c.id=e.capture_id
                                     where w.phone=%s and e.description=%s''',
                                  (phone, description)).fetchall()
                if len(rows) != 1 or rows[0][2:4] != (category, amount):
                    raise AssertionError(f'Synthetic expense fixture differs for {phone}; no changes committed.')
                worker, expense_id, _, _, paid_at, captured_at = rows[0]
                if paid_at is None:
                    db.execute('''update expense_claims set paid_at=%s
                                  where worker_id=%s and id=%s and paid_at is null''',
                               (captured_at, worker, expense_id))
                    updated += 1
    print(f'Synthetic demo expense dates filled: {updated}; financial amounts unchanged.')


if __name__ == '__main__':
    main()
