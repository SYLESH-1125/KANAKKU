"""Safe CSV intake: preserve source rows for worker review without classifying credits as income."""

import csv
import hashlib
import io
import json
from datetime import UTC, date, datetime
from decimal import Decimal, InvalidOperation
from uuid import UUID, uuid5

from psycopg import Connection
from psycopg.types.json import Jsonb

from app.core.errors import Problem
from app.schemas.stage1 import ImportResult

MAX_IMPORT_ROWS = 500
MAX_AMOUNT_PAISE = 1_00_00_000 * 100


def _parse_rows(data: bytes) -> list[dict]:
    try:
        text = data.decode("utf-8-sig")
    except UnicodeDecodeError as exc:
        raise Problem(422, "CSV_ENCODING", "Save the CSV as UTF-8 and try again.") from exc
    reader = csv.DictReader(io.StringIO(text, newline=""))
    if not reader.fieldnames:
        raise Problem(422, "CSV_HEADERS", "The CSV needs a header row.")
    normalized = {str(name or "").strip().casefold(): name for name in reader.fieldnames}
    aliases = {
        "date": ("date", "transaction date", "occurred_on"),
        "description": ("description", "details", "narration", "particulars"),
        "amount": ("amount", "amount_inr", "value"),
        "direction": ("direction", "type", "debit_credit"),
        "reference": ("reference", "transaction_id", "ref"),
    }
    columns = {
        key: next((normalized[name] for name in candidates if name in normalized), None)
        for key, candidates in aliases.items()
    }
    if columns["amount"] is None or columns["description"] is None:
        raise Problem(422, "CSV_HEADERS", "CSV must include amount and description columns.")

    rows: list[dict] = []
    try:
        for line_number, row in enumerate(reader, start=2):
            if len(rows) >= MAX_IMPORT_ROWS:
                raise Problem(413, "CSV_TOO_MANY_ROWS", f"Import up to {MAX_IMPORT_ROWS} rows at a time.")
            if not row or not any(str(value or "").strip() for value in row.values()):
                continue
            amount_raw = str(row.get(columns["amount"]) or "").strip().replace(",", "")
            amount = Decimal(amount_raw)
            if not amount.is_finite() or amount <= 0 or amount.as_tuple().exponent < -2:
                raise ValueError("amount must be positive with at most two decimal places")
            paise = int(amount * 100)
            if paise > MAX_AMOUNT_PAISE:
                raise ValueError("amount is outside the allowed range")
            date_raw = str(row.get(columns["date"]) or "").strip() if columns["date"] else ""
            occurred_on = date.fromisoformat(date_raw) if date_raw else None
            direction_raw = str(row.get(columns["direction"]) or "").strip().upper() if columns["direction"] else ""
            direction = direction_raw if direction_raw in {"IN", "OUT", "CREDIT", "DEBIT"} else "UNKNOWN"
            if direction == "CREDIT":
                direction = "IN"
            elif direction == "DEBIT":
                direction = "OUT"
            description = str(row.get(columns["description"]) or "").strip()
            reference = str(row.get(columns["reference"]) or "").strip()[:200] if columns["reference"] else ""
            rows.append({
                "line_number": line_number,
                "date": occurred_on.isoformat() if occurred_on else None,
                "amount_paise": paise,
                "amount_input": amount_raw,
                "direction": direction,
                "description": description[:1000],
                "reference": reference or None,
                "classification": "UNCLASSIFIED",
                "source_type": "CSV",
            })
    except (InvalidOperation, ValueError) as exc:
        raise Problem(422, "CSV_ROW_INVALID", f"Invalid amount or ISO date near CSV line {line_number}.") from exc
    if not rows:
        raise Problem(422, "CSV_EMPTY", "The CSV contains no transaction rows.")
    return rows


def import_csv(
    connection: Connection,
    worker: UUID,
    client_request_id: UUID,
    source_name: str,
    filename: str,
    data: bytes,
) -> ImportResult:
    if len(data) > 2_000_000:
        raise Problem(413, "CSV_TOO_LARGE", "CSV files must be 2 MB or smaller.")
    if not filename.lower().endswith(".csv"):
        raise Problem(415, "CSV_FILE_REQUIRED", "Choose a CSV file.")
    rows = _parse_rows(data)
    request_hash = hashlib.sha256(data).hexdigest()
    batch_id = uuid5(client_request_id, str(worker))
    safe_filename = filename.replace("\\", "/").rsplit("/", 1)[-1][:180] or "import.csv"
    now = datetime.now(UTC)
    with connection.transaction():
        existing = connection.execute(
            "select id, request_hash, source_filename, row_count from import_batches where worker_id = %s and client_request_id = %s",
            (worker, client_request_id),
        ).fetchone()
        if existing is not None:
            if existing[1] != request_hash:
                raise Problem(409, "IMPORT_IDEMPOTENCY_CONFLICT", "This import request ID was already used for a different file.")
            observation_ids = [uuid5(existing[0], f"observation:{index}") for index in range(1, existing[3] + 1)]
            return ImportResult(import_batch_id=existing[0], source_filename=existing[2], row_count=existing[3], status="NEEDS_REVIEW", observation_ids=observation_ids)

        connection.execute(
            """insert into import_batches
                 (worker_id, id, source_type, source_name, imported_at, client_request_id,
                  request_hash, source_filename, row_count)
               values (%s, %s, 'CSV', %s, %s, %s, %s, %s, %s)""",
            (worker, batch_id, source_name[:120] or safe_filename, now, client_request_id,
             request_hash, safe_filename, len(rows)),
        )
        for row_index, row in enumerate(rows, start=1):
            capture_id = uuid5(batch_id, f"capture:{row_index}")
            observation_id = uuid5(batch_id, f"observation:{row_index}")
            event_id = uuid5(batch_id, f"event:{row_index}")
            row_json = json.dumps(row, sort_keys=True, separators=(",", ":"))
            row_hash = hashlib.sha256(row_json.encode()).hexdigest()
            source_reference = f"{batch_id}:row:{row['line_number']}"
            connection.execute(
                """insert into capture_sessions
                     (worker_id, id, actor_id, source_type, source_record_reference,
                      income_stream_id, captured_at, language, client_request_id,
                      request_hash, processing_status)
                   values (%s, %s, null, 'CSV', %s, null, %s, null, %s, %s, 'REVIEW')""",
                (worker, capture_id, source_reference, now, uuid5(batch_id, f"request:{row_index}"), row_hash),
            )
            connection.execute(
                """insert into source_observations
                     (worker_id, id, capture_id, source_type, source_record_reference,
                      raw_content_reference, content_text, parsed_candidate, captured_at)
                   values (%s, %s, %s, 'CSV', %s, %s, %s, %s, %s)""",
                (worker, observation_id, capture_id, source_reference,
                 f"import:{batch_id}:row:{row['line_number']}", row["description"], Jsonb(row), now),
            )
            connection.execute(
                """insert into stage2_outbox_events
                     (event_id, worker_id, event_type, schema_version, aggregate_type,
                      aggregate_id, payload)
                   values (%s, %s, 'source.observation.imported', 1, 'SOURCE_OBSERVATION', %s, %s)""",
                (event_id, worker, observation_id, Jsonb({
                    "event_id": str(event_id), "worker_id": str(worker),
                    "import_batch_id": str(batch_id), "source_observation_id": str(observation_id),
                    "source_type": "CSV", "classification": "UNCLASSIFIED",
                    "claim_version": 1, "schema_version": 1, "captured_at": now.isoformat(),
                })),
            )
    return ImportResult(
        import_batch_id=batch_id, source_filename=safe_filename,
        row_count=len(rows), status="NEEDS_REVIEW",
        observation_ids=[uuid5(batch_id, f"observation:{index}") for index in range(1, len(rows) + 1)],
    )


def parse_csv_for_test(data: bytes) -> list[dict]:
    """Public pure parser for focused schema/validation tests."""
    return _parse_rows(data)
