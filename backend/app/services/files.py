"""Photos of receipts and bills, kept in one folder for each worker and named by their contents."""

import hashlib
import os
import shutil
from pathlib import Path
from uuid import UUID

from psycopg import Connection

from app.core.errors import Problem

TYPES = {
    b"\x89PNG": "image/png",
    b"\xff\xd8\xff": "image/jpeg",
    b"RIFF": "image/webp",
    b"%PDF-": "application/pdf",
}


def content_type(data: bytes) -> str | None:
    return next((kind for start, kind in TYPES.items() if data.startswith(start)), None)


def _path(root: Path, worker: UUID, fingerprint: str) -> Path:
    # Both parts are checked by their types: a UUID, and 64 hexadecimal letters.
    return root / str(worker) / fingerprint


def save(connection: Connection, root: Path, worker: UUID, fingerprint: str, data: bytes) -> None:
    wanted = connection.execute(
        """select 1 from receipts where worker_id = %(w)s and fingerprint = %(f)s
           union all select 1 from bills where worker_id = %(w)s and fingerprint = %(f)s
           union all select 1 from evidence_items where worker_id = %(w)s and fingerprint = %(f)s""",
        {"w": worker, "f": fingerprint},
    ).fetchone()
    if not wanted:
        raise Problem(404, "NOT_FOUND", "No record uses this file.")
    if hashlib.sha256(data).hexdigest() != fingerprint or not content_type(data):
        raise Problem(422, "UNREADABLE_FILE", "The file does not match its record.")
    path = _path(root, worker, fingerprint)
    path.parent.mkdir(parents=True, exist_ok=True)
    # Written beside its final name first, so a stopped upload never looks complete.
    part = path.with_suffix(".part")
    part.write_bytes(data)
    os.replace(part, path)
    connection.execute(
        """insert into files (worker_id, fingerprint, size) values (%s, %s, %s)
           on conflict do nothing""",
        (worker, fingerprint, len(data)),
    )


def read(root: Path, worker: UUID, fingerprint: str) -> bytes:
    try:
        return _path(root, worker, fingerprint).read_bytes()
    except FileNotFoundError as error:
        raise Problem(404, "NOT_FOUND", "This file is not here.") from error


def erase_all(root: Path, worker: UUID) -> None:
    folder = (root / str(worker)).resolve()
    if folder.parent != root.resolve():
        raise RuntimeError("Refusing to delete outside the files folder")
    shutil.rmtree(folder, ignore_errors=True)


def missing(connection: Connection, worker: UUID) -> list[str]:
    """Photos that records mention but no phone has sent yet."""
    rows = connection.execute(
        """select fingerprint from (
             select fingerprint from receipts where worker_id = %(w)s
             union select fingerprint from bills where worker_id = %(w)s
             union select fingerprint from evidence_items where worker_id = %(w)s
           ) used
           where not exists (
             select 1 from files where worker_id = %(w)s and files.fingerprint = used.fingerprint
           )""",
        {"w": worker},
    ).fetchall()
    return [row[0] for row in rows]
