"""Applies the numbered files in backend/migrations, each once and in order.

On a real server run `python -m app.db.migrate` as its own step before starting the new version.
The private development database is upgraded by the app when it starts.
"""

from psycopg import Connection

from app.core.config import BACKEND_DIR, get_settings
from app.db.connection import open_pool

FOLDER = BACKEND_DIR / "migrations"


def migrate(connection: Connection) -> list[str]:
    with connection.transaction():
        # Two servers starting together wait for each other here.
        connection.execute("select pg_advisory_xact_lock(hashtext('kanakku migrations'))")
        connection.execute("create table if not exists migrations (name text primary key)")
        done = {row[0] for row in connection.execute("select name from migrations").fetchall()}
        new = [file for file in sorted(FOLDER.glob("*.sql")) if file.name not in done]
        for file in new:
            connection.execute(file.read_text(encoding="utf-8"))
            connection.execute("insert into migrations (name) values (%s)", (file.name,))
    return [file.name for file in new]


if __name__ == "__main__":
    with open_pool(get_settings()) as pool, pool.connection() as connection:
        print("Applied:", ", ".join(migrate(connection)) or "nothing new")
