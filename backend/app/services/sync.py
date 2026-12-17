"""Merges a phone's records with the server's, and returns what the phone does not have.

Records are add-only on both sides, so merging only ever adds. Sending the same thing twice adds
nothing. If two phones corrected the same record, both corrections are kept, one after the other.
"""

from datetime import UTC, datetime
from uuid import UUID

from psycopg import Connection, sql
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb

from app.schemas.account import Profile
from app.schemas.records import (
    Acknowledgement,
    Bill,
    ProfileCopy,
    Receipt,
    Record,
    SyncReply,
    SyncRequest,
    Transaction,
    Version,
)
from app.services import files

PAGE = 100


def lock_worker(connection: Connection, worker: UUID) -> None:
    """One writer at a time for each worker. It also keeps change numbers in order, so a phone
    that has seen change 8 can never miss change 7."""
    connection.execute("select pg_advisory_xact_lock(hashtextextended(%s::text, 0))", (worker,))


def sync(connection: Connection, worker: UUID, request: SyncRequest) -> SyncReply:
    with connection.transaction():
        lock_worker(connection, worker)
        for record in request.records:
            if _merge(connection, worker, record):
                mark_changed(connection, worker, record.transaction.id)
        profile = _merge_profile(connection, worker, request.profile)
        ids, cursor, has_more = _changes_after(connection, worker, request.cursor)
        return SyncReply(
            cursor=cursor,
            records=load_records(connection, worker, ids),
            has_more=has_more,
            profile=profile,
            wanted_files=files.missing(connection, worker),
        )


def mark_changed(connection: Connection, worker: UUID, transaction: UUID) -> None:
    connection.execute(
        """insert into record_changes (worker_id, transaction_id) values (%s, %s)
           on conflict (worker_id, transaction_id) do update
           set seq = nextval('record_change_seq')""",
        (worker, transaction),
    )


def _insert(connection: Connection, table: str, values: dict) -> bool:
    """True when a new row was added, false when the server already had it."""
    query = sql.SQL("insert into {} ({}) values ({}) on conflict do nothing").format(
        sql.Identifier(table),
        sql.SQL(", ").join(map(sql.Identifier, values)),
        sql.SQL(", ").join(map(sql.Placeholder, values)),
    )
    return connection.execute(query, values).rowcount == 1


def _merge(connection: Connection, worker: UUID, record: Record) -> bool:
    key = {"worker_id": worker, "transaction_id": record.transaction.id}
    changed = _insert(
        connection, "transactions", {"worker_id": worker, **record.transaction.model_dump()}
    )

    known = {
        _content(one): one.version for one in _versions(connection, worker, [key["transaction_id"]])
    }
    last = max(known.values(), default=0)
    numbers: dict[int, int] = {}
    for version in sorted(record.versions, key=lambda one: one.version):
        content = _content(version)
        if content not in known:
            last += 1
            known[content] = last
            _insert(
                connection, "transaction_versions", {**key, **version.model_dump(), "version": last}
            )
            changed = True
        numbers[version.version] = known[content]
    amounts = {number: content[0] for content, number in known.items()}

    for answer in record.acknowledgements:
        # An answer from the customer's own phone is made only by the server. A phone sends back
        # the ones it received, and any that the server did not make are ignored.
        if answer.method == "CUSTOMER_LINK" or answer.version not in numbers:
            continue
        number = numbers[answer.version]
        values = {**key, **answer.model_dump(), "version": number}
        values.update(confirmer=None, device=None)
        if answer.paid_paise is not None:
            agreed = agrees(
                bool(answer.work_done),
                bool(answer.amount_right),
                bool(answer.paid),
                answer.paid_paise,
                amounts[number],
            )
            values["outcome"] = "AGREED" if agreed else "DISAGREED"
        changed |= _insert(connection, "acknowledgements", values)

    # One file or bank reference supports one record. If another record has it, this one goes on
    # without it and becomes the worker's own word.
    if record.receipt:
        changed |= _insert(connection, "receipts", {**key, **record.receipt.model_dump()})
    if record.bill:
        changed |= _insert(connection, "bills", {**key, **record.bill.model_dump()})
    return changed


def agrees(done: bool, right: bool, paid: bool, paid_paise: int, amount_paise: int) -> bool:
    """Three yeses and the same amount. The phone has the same rule."""
    return done and right and paid and paid_paise == amount_paise


def _content(version: Version) -> tuple:
    """Everything except the number, which can differ between phones. The amount comes first."""
    values = version.model_dump(exclude={"version"})
    return (values.pop("amount_paise"), *(values[name] for name in sorted(values)))


def _merge_profile(
    connection: Connection, worker: UUID, sent: ProfileCopy | None
) -> ProfileCopy | None:
    data, updated_at = connection.execute(
        "select profile, profile_updated_at from workers where id = %s", (worker,)
    ).fetchone()
    # A phone with its clock set ahead must not win for ever.
    now = datetime.now(UTC)
    now = now.replace(microsecond=now.microsecond // 1000 * 1000)
    sent_at = min(sent.updated_at, now) if sent else None
    if sent and (updated_at is None or sent_at > updated_at):
        connection.execute(
            "update workers set profile = %s, profile_updated_at = %s where id = %s",
            (Jsonb(sent.data.model_dump()), sent_at, worker),
        )
        return None
    if updated_at is None or (sent_at and sent_at == updated_at):
        return None
    return ProfileCopy(data=Profile.model_validate(data), updated_at=updated_at)


def _changes_after(connection: Connection, worker: UUID, cursor: int):
    rows = connection.execute(
        """select transaction_id, seq from record_changes
           where worker_id = %s and seq > %s order by seq limit %s""",
        (worker, cursor, PAGE + 1),
    ).fetchall()
    page = rows[:PAGE]
    return [row[0] for row in page], page[-1][1] if page else cursor, len(rows) > PAGE


def _rows(connection: Connection, query: str, worker: UUID, ids: list[UUID]) -> list[dict]:
    with connection.cursor(row_factory=dict_row) as rows:
        return rows.execute(query, (worker, ids)).fetchall()


def _read(model, row: dict):
    return model.model_validate({name: row[name] for name in model.model_fields})


def _versions(connection: Connection, worker: UUID, ids: list[UUID]) -> list[Version]:
    query = """select * from transaction_versions
               where worker_id = %s and transaction_id = any(%s) order by version"""
    return [_read(Version, row) for row in _rows(connection, query, worker, ids)]


def load_records(connection: Connection, worker: UUID, ids: list[UUID]) -> list[Record]:
    """Whole records in the order asked for, with one query for each table."""
    if not ids:
        return []

    def by_record(table: str, order: str) -> dict[UUID, list[dict]]:
        groups: dict[UUID, list[dict]] = {}
        query = f"select * from {table} where worker_id = %s and transaction_id = any(%s) order by {order}"
        for row in _rows(connection, query, worker, ids):
            groups.setdefault(row["transaction_id"], []).append(row)
        return groups

    transactions = {
        row["id"]: row
        for row in _rows(
            connection,
            "select * from transactions where worker_id = %s and id = any(%s)",
            worker,
            ids,
        )
    }
    versions = by_record("transaction_versions", "version")
    answers = by_record("acknowledgements", "answered_at, id")
    receipts = by_record("receipts", "transaction_id")
    bills = by_record("bills", "transaction_id")
    return [
        Record(
            transaction=_read(Transaction, transactions[id]),
            versions=[_read(Version, row) for row in versions[id]],
            acknowledgements=[_read(Acknowledgement, row) for row in answers.get(id, [])],
            receipt=_read(Receipt, receipts[id][0]) if id in receipts else None,
            bill=_read(Bill, bills[id][0]) if id in bills else None,
        )
        for id in ids
    ]
