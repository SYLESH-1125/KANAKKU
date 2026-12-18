"""Idempotent entry point for the five private integration demo workers."""
from app.core.config import BACKEND_DIR, get_settings
from app.db.connection import open_pool
from scripts import (
    enrich_demo_passports,
    seed_analysis_demo,
    seed_stage1_demo,
    seed_stage3_longitudinal_demo,
)


def main() -> None:
    settings = get_settings()
    allowed = (BACKEND_DIR / 'var' / 'integration-demo-postgres').resolve()
    if not settings.demo_enabled or settings.local_database_dir.resolve() != allowed:
        raise SystemExit('Refusing to seed outside the integration development database.')
    with open_pool(settings) as pool, pool.connection() as db:
        phones = {row[0] for row in db.execute(
            "select phone from workers where phone in ('+919000000001','+919000000002','+919000000003') "
            'and demo_synthetic=true').fetchall()}
    if not phones:
        seed_stage1_demo.main()
    elif phones != {'+919000000001', '+919000000002', '+919000000003'}:
        raise SystemExit('Partial baseline demo exists; refusing to alter it automatically.')
    else:
        print('Three baseline demo workers are present; no baseline records changed.')
    seed_stage3_longitudinal_demo.main()
    enrich_demo_passports.main()
    seed_analysis_demo.main()


if __name__ == '__main__':
    main()
