"""Online, recoverable pg_dump of only the isolated integration demo database."""
import os
import subprocess
from datetime import UTC, datetime
from pathlib import Path

from psycopg.conninfo import conninfo_to_dict

from app.core.config import BACKEND_DIR, get_settings
from app.db.connection import open_pool


def main() -> None:
    settings = get_settings()
    expected = (BACKEND_DIR / 'var' / 'integration-demo-postgres').resolve()
    if settings.database_url or settings.local_database_dir.resolve() != expected:
        raise SystemExit('Refusing to back up a database outside the integration demo directory.')
    target_dir = BACKEND_DIR / 'var' / 'integration-backups'
    target_dir.mkdir(parents=True, exist_ok=True)
    target = target_dir / f"before-stage4-{datetime.now(UTC):%Y%m%d-%H%M%S}.dump"
    with open_pool(settings) as pool:
        params = conninfo_to_dict(pool.conninfo)
        environment = os.environ.copy()
        for name, key in [('PGHOST', 'host'), ('PGPORT', 'port'), ('PGUSER', 'user'),
                          ('PGPASSWORD', 'password'), ('PGDATABASE', 'dbname')]:
            if params.get(key):
                environment[name] = str(params[key])
        executable = Path('C:/Program Files/PostgreSQL/16/bin/pg_dump.exe')
        subprocess.run([str(executable), '--format=custom', f'--file={target}'],
                       check=True, env=environment, capture_output=True)
    if target.stat().st_size < 1000:
        raise RuntimeError('Database backup is unexpectedly small.')
    print(f'Backup ready: {target} ({target.stat().st_size} bytes)')


if __name__ == '__main__':
    main()
