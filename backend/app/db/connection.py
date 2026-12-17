from collections.abc import Iterator
from contextlib import contextmanager

from psycopg import Error
from psycopg_pool import ConnectionPool, PoolClosed, PoolTimeout

from app.core.config import Settings


@contextmanager
def open_pool(settings: Settings) -> Iterator[ConnectionPool]:
    """Connection pool for the configured database, or for a local one when none is set."""
    url = settings.database_url or _start_local_database(settings)
    with ConnectionPool(url, min_size=1, max_size=5, timeout=5, open=True) as pool:
        yield pool


def _start_local_database(settings: Settings) -> str:
    # Imported here because it is a development tool and is not installed on a real server.
    import pixeltable_pgserver

    settings.local_database_dir.mkdir(parents=True, exist_ok=True)
    return pixeltable_pgserver.get_server(settings.local_database_dir).get_uri()


def is_database_up(pool: ConnectionPool) -> bool:
    try:
        with pool.connection(timeout=2) as connection:
            connection.execute("select 1")
        return True
    except (Error, PoolClosed, PoolTimeout):
        return False
