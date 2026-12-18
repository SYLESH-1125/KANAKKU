"""Authenticated review of the same persisted drafts used by the WhatsApp bot."""

from dataclasses import fields
from datetime import UTC, datetime, time
from pathlib import Path
from uuid import UUID, uuid5

from psycopg import Connection
from psycopg.rows import class_row

from app.core.errors import Problem
from app.schemas.stage1 import CaptureEnvelope, PaymentInput, WorkPaymentCreate
from app.services import stage1, whatsapp
from app.services.sync import lock_worker


def _draft(connection: Connection, worker: UUID, draft_id: UUID, *, lock: bool = False) -> whatsapp.Draft:
    suffix = " for update" if lock else ""
    with connection.cursor(row_factory=class_row(whatsapp.Draft)) as rows:
        draft = rows.execute(
            f"select * from whatsapp_drafts where worker_id=%s and id=%s{suffix}",
            (worker, draft_id),
        ).fetchone()
    if draft is None:
        raise Problem(404, "DRAFT_NOT_FOUND", "Draft not found.")
    return draft


def view(draft: whatsapp.Draft) -> dict:
    missing = []
    if draft.conflict:
        missing.append("Resolve the differing receipt details")
    if draft.amount_paise is None:
        missing.append("Amount")
    if draft.direction is None:
        missing.append("Money received or spent")
    if draft.category is None:
        missing.append("Financial category")
    if draft.payment_method is None:
        missing.append("Payment method")
    if not draft.description:
        missing.append("Work or money description")
    return {
        "id": draft.id, "status": draft.status, "source": "WHATSAPP",
        "received_at": draft.received_at, "amount_paise": draft.amount_paise,
        "customer_name": draft.customer_name, "description": draft.description,
        "payment_method": draft.payment_method, "direction": draft.direction,
        "category": draft.category, "occurred_on": draft.occurred_on,
        "suggested_occupation_code": whatsapp.suggested_occupation(draft.description),
        "missing_fields": missing, "has_receipt": bool(draft.fingerprint),
    }


def list_open(connection: Connection, worker: UUID, include_saved: bool = False) -> list[dict]:
    with connection.cursor(row_factory=class_row(whatsapp.Draft)) as rows:
        drafts = rows.execute(
            """select * from whatsapp_drafts where worker_id=%s and
               (status='OPEN' or (%s and status='SAVED'))
               order by received_at desc limit 20""", (worker, include_saved),
        ).fetchall()
    result = []
    for draft in drafts:
        item = view(draft)
        if draft.status == "SAVED":
            linked = connection.execute(
                """select distinct a.work_event_id from source_observations s
                   join payment_claims p on p.worker_id=s.worker_id and p.source_observation_id=s.id
                   join allocation_claims a on a.worker_id=p.worker_id and a.payment_claim_id=p.id
                   where s.worker_id=%s and s.source_record_reference=%s limit 1""",
                (worker, draft.message_id),
            ).fetchone()
            item["work_event_id"] = linked[0] if linked else None
        result.append(item)
    return result


def get_open(connection: Connection, worker: UUID, draft_id: UUID) -> dict:
    draft = _draft(connection, worker, draft_id)
    if draft.status == "DROPPED":
        raise Problem(404, "DRAFT_NOT_FOUND", "Draft is no longer awaiting review.")
    return view(draft)


def update_open(connection: Connection, worker: UUID, draft_id: UUID, changes: dict) -> dict:
    allowed = {field.name for field in fields(whatsapp.Draft)} & {
        "amount_paise", "customer_name", "description", "payment_method",
        "direction", "category", "occurred_on",
    }
    with connection.transaction():
        lock_worker(connection, worker)
        draft = _draft(connection, worker, draft_id, lock=True)
        if draft.status != "OPEN":
            raise Problem(409, "DRAFT_RESOLVED", "This draft has already been resolved.")
        selected = {key: value for key, value in changes.items() if key in allowed}
        if "amount_paise" in selected or "occurred_on" in selected:
            selected.update(conflict=None, conflict_paise=None, conflict_on=None)
        if selected:
            assignments = ", ".join(f"{key}=%({key})s" for key in selected)
            connection.execute(
                f"update whatsapp_drafts set {assignments}, updated_at=now() where worker_id=%(worker)s and id=%(id)s",
                {**selected, "worker": worker, "id": draft_id},
            )
        return get_open(connection, worker, draft_id)


def discard(connection: Connection, worker: UUID, draft_id: UUID) -> None:
    with connection.transaction():
        lock_worker(connection, worker)
        draft = _draft(connection, worker, draft_id, lock=True)
        if draft.status == "SAVED":
            raise Problem(409, "DRAFT_ALREADY_SAVED", "A saved financial record cannot be discarded here.")
        if draft.status == "OPEN":
            connection.execute("update whatsapp_drafts set status='DROPPED',updated_at=now() where id=%s", (draft_id,))


def confirm(connection: Connection, files_root: Path, worker: UUID, draft_id: UUID,
            *, income_stream_id: UUID | None, work_value_paise: int | None,
            settlement_work_id: UUID | None) -> dict:
    with connection.transaction():
        lock_worker(connection, worker)
        draft = _draft(connection, worker, draft_id, lock=True)
        if draft.status == "SAVED":
            return {"status": "SAVED", "record_id": draft.transaction_id}
        if draft.status != "OPEN":
            raise Problem(409, "DRAFT_RESOLVED", "This draft is no longer open.")
        if whatsapp._next_step(draft) != "check":
            raise Problem(422, "DRAFT_INCOMPLETE", "Check the missing draft details before saving.")
        if draft.direction is None or draft.category not in whatsapp.KINDS.get(draft.direction, []):
            raise Problem(422, "DRAFT_CLASSIFICATION", "Check the kind of money and its direction before saving.")
        if settlement_work_id is not None:
            if draft.direction != "IN" or draft.category != "WORK_INCOME":
                raise Problem(422, "SETTLEMENT_NOT_INCOME", "Choose a work-income draft for settlement.")
            if draft.amount_paise is None or draft.payment_method is None:
                raise Problem(422, "DRAFT_INCOMPLETE", "Confirm an amount and payment method first.")
            stable_id = lambda suffix: uuid5(draft.id, f"kanakku-whatsapp:settlement:{settlement_work_id}:{suffix}")
            paid_at = (datetime.combine(draft.occurred_on, time.min, tzinfo=whatsapp.INDIA).astimezone(UTC)
                       if draft.occurred_on else None)
            result = stage1.add_payment_to_work(connection, worker, settlement_work_id,
                WorkPaymentCreate(
                    envelope=CaptureEnvelope(
                        client_request_id=stable_id("capture"), source_type="WHATSAPP",
                        source_record_reference=draft.message_id, captured_at=draft.received_at,
                        content_text=(draft.source_text or draft.description or "WhatsApp settlement")[:4000],
                        parsed_candidate={"worker_confirmed": True, "confirmation_method": "APP_DRAFT_REVIEW",
                                          "target_work_event_id": str(settlement_work_id)},
                    ),
                    payment=PaymentInput(
                        id=stable_id("payment"), amount_paise=draft.amount_paise,
                        payment_method=draft.payment_method if draft.payment_method in {"CASH", "UPI", "BANK"} else "UNKNOWN",
                        claim_kind="RECEIPT", financial_class="WORK_INCOME",
                        reported_status="REPORTED_RECEIVED", paid_at=paid_at,
                        reference=draft.read_reference,
                    ), allocated_paise=draft.amount_paise,
                ))
            record_id = result.legacy_transaction_ids[0] if result.legacy_transaction_ids else settlement_work_id
            work_id = settlement_work_id
        else:
            record_id = whatsapp.save_draft(
                connection, files_root, draft, income_stream_id=income_stream_id,
                work_value_paise=work_value_paise,
            )
            work_id = uuid5(draft.id, "kanakku-whatsapp:work-event") if draft.category == "WORK_INCOME" else None
        connection.execute(
            "update whatsapp_drafts set status='SAVED', transaction_id=%s, updated_at=now() where worker_id=%s and id=%s",
            (record_id, worker, draft_id),
        )
        return {"status": "SAVED", "record_id": record_id, "work_event_id": work_id}
