"""Deterministic Stage 1 financial-claim writes and the Stage 2 outbox boundary."""

import hashlib
import json
import secrets
from datetime import UTC, datetime
from pathlib import Path
from uuid import UUID, uuid4
from zoneinfo import ZoneInfo

from psycopg import Connection
from psycopg.types.json import Jsonb

from app.core.errors import Problem
from app.schemas.stage1 import (
    AllocationInput,
    EvidenceAttachResult,
    ExpenseCaptureCreate,
    IncomeStreamCreate,
    IncomeStreamView,
    MovementCaptureCreate,
    PaymentInput,
    ReceivableView,
    ServiceCreate,
    ServiceView,
    SimpleCaptureResult,
    Template,
    WorkCaptureCreate,
    WorkCaptureResult,
    WorkLineInput,
    WorkPaymentCreate,
)
from app.services import files
from app.services.sync import mark_changed

LETTERS = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"
INDIA = ZoneInfo("Asia/Kolkata")


def calculate_settlement(
    line_items: list[WorkLineInput],
    payments: list[PaymentInput],
    allocations: list[AllocationInput],
) -> tuple[int | None, int, int | None, int, str]:
    """Deterministic claimed settlement summary. Unknown obligation is never treated as zero."""
    by_id = {payment.id: payment for payment in payments}
    known = all(line.agreed_amount_paise is not None for line in line_items)
    agreed = sum(line.agreed_amount_paise or 0 for line in line_items) if known else None
    received = sum(
        allocation.allocated_paise
        for allocation in allocations
        if allocation.payment_claim_id in by_id
        and by_id[allocation.payment_claim_id].reported_status == "REPORTED_RECEIVED"
    )
    outstanding = max(agreed - received, 0) if agreed is not None else None
    overpaid = max(received - agreed, 0) if agreed is not None else 0
    return agreed, received, outstanding, overpaid, "COMPLETE" if known else "INCOMPLETE"


def templates(connection: Connection) -> list[Template]:
    rows = connection.execute(
        """select code, version, label, config from occupation_templates
           where active order by code, version"""
    ).fetchall()
    result = []
    for code, version, label, config in rows:
        services = config.get("services", [])
        result.append(Template.model_validate({"code": code, "version": version, "label": label, "services": services}))
    return result


def create_income_stream(
    connection: Connection, worker: UUID, body: IncomeStreamCreate
) -> IncomeStreamView:
    with connection.transaction():
        row = connection.execute(
            """select version, config from occupation_templates where code = %s and active
               order by version desc limit 1""",
            (body.occupation_code,),
        ).fetchone()
        if row is None:
            raise Problem(422, "UNKNOWN_OCCUPATION", "This occupation template is not available.")
        stream = uuid4()
        (created_at,) = connection.execute(
            """insert into income_streams (worker_id, id, occupation_code, occupation_version, label)
               values (%s, %s, %s, %s, %s) returning created_at""",
            (worker, stream, body.occupation_code, row[0], body.label.strip()),
        ).fetchone()
        for service in row[1].get("services", []):
            connection.execute(
                """insert into worker_services
                     (worker_id, income_stream_id, id, template_code, label, aliases)
                   values (%s, %s, %s, %s, %s, %s)""",
                (worker, stream, uuid4(), service["code"], service["label"], service.get("aliases", [])),
            )
        return IncomeStreamView(
            id=stream,
            occupation_code=body.occupation_code,
            occupation_version=row[0],
            label=body.label.strip(),
            created_at=created_at,
        )


def list_income_streams(connection: Connection, worker: UUID) -> list[IncomeStreamView]:
    rows = connection.execute(
        """select id, occupation_code, occupation_version, label, created_at
           from income_streams where worker_id = %s and archived_at is null order by created_at, id""",
        (worker,),
    ).fetchall()
    return [
        IncomeStreamView(
            id=row[0], occupation_code=row[1], occupation_version=row[2], label=row[3], created_at=row[4]
        )
        for row in rows
    ]


def create_service(
    connection: Connection, worker: UUID, stream: UUID, body: ServiceCreate
) -> ServiceView:
    with connection.transaction():
        if connection.execute(
            "select 1 from income_streams where worker_id = %s and id = %s and archived_at is null",
            (worker, stream),
        ).fetchone() is None:
            raise Problem(404, "NOT_FOUND", "Income stream not found.")
        service_id = uuid4()
        row = connection.execute(
            """insert into worker_services
                 (worker_id, income_stream_id, id, label, aliases, default_rate_paise)
               values (%s, %s, %s, %s, %s, %s)
               returning label, aliases, default_rate_paise""",
            (worker, stream, service_id, body.label.strip(), body.aliases, body.default_rate_paise),
        ).fetchone()
        return ServiceView(
            id=service_id,
            income_stream_id=stream,
            label=row[0],
            aliases=row[1],
            default_rate_paise=row[2],
        )


def list_services(connection: Connection, worker: UUID) -> list[ServiceView]:
    rows = connection.execute(
        """select id, income_stream_id, label, aliases, default_rate_paise
           from worker_services where worker_id = %s order by label, id""",
        (worker,),
    ).fetchall()
    return [
        ServiceView(id=r[0], income_stream_id=r[1], label=r[2], aliases=r[3], default_rate_paise=r[4])
        for r in rows
    ]


def _hash(body: WorkCaptureCreate) -> str:
    canonical = json.dumps(body.model_dump(mode="json", by_alias=False), sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(canonical.encode()).hexdigest()


def _public_id() -> str:
    return "KNK-" + "".join(secrets.choice(LETTERS) for _ in range(4)) + "-" + "".join(
        secrets.choice(LETTERS) for _ in range(4)
    )


def _legacy_category(financial_class: str) -> str:
    return financial_class


def _legacy_transaction(
    connection: Connection,
    worker: UUID,
    payment: PaymentInput,
    *,
    description: str,
    customer_name: str | None,
    customer_phone: str | None,
    recorded_at: datetime,
    source: str = "MANUAL",
) -> UUID | None:
    # The legacy timeline requires an event date. Never invent one from capture time.
    if (
        payment.paid_at is None
        or payment.reported_status != "REPORTED_RECEIVED"
        or payment.financial_class == "UNCLASSIFIED"
    ):
        return None
    if source not in {"MANUAL", "RECEIPT", "WHATSAPP"}:
        raise Problem(422, "INVALID_CAPTURE_SOURCE", "This capture source is not supported.")
    transaction_id = uuid4()
    category = _legacy_category(payment.financial_class)
    amount_day = payment.paid_at.astimezone(INDIA).date()
    connection.execute(
        """insert into transactions (worker_id, id, public_id, direction, currency, source, recorded_at)
           values (%s, %s, %s, 'IN', 'INR', %s, %s)""",
        (worker, transaction_id, _public_id(), source, recorded_at),
    )
    connection.execute(
        """insert into transaction_versions
             (worker_id, transaction_id, version, amount_paise, occurred_on, description,
              payment_method, category, customer_name, customer_phone, work_type, ordered_on,
              completed_on, repeat_customer, part_payment, notes, cancelled, created_at)
           values (%s, %s, 1, %s, %s, %s, %s, %s, %s, %s, null, null, null, null, false, null, false, %s)""",
        (
            worker,
            transaction_id,
            payment.amount_paise,
            amount_day,
            description,
            payment.payment_method if payment.payment_method in {"CASH", "UPI", "BANK", "OTHER"} else "OTHER",
            category,
            customer_name,
            customer_phone,
            recorded_at,
        ),
    )
    mark_changed(connection, worker, transaction_id)
    return transaction_id


def _current_result(
    connection: Connection, worker: UUID, capture_id: UUID, work_id: UUID, outbox_id: UUID
) -> WorkCaptureResult:
    unknown_count, known_sum = connection.execute(
        """select count(*) filter (where agreed_amount_paise is null),
                  coalesce(sum(agreed_amount_paise), 0)
           from work_line_items where worker_id = %s and work_event_id = %s""",
        (worker, work_id),
    ).fetchone()
    (allocated,) = connection.execute(
        """select coalesce(sum(a.allocated_paise), 0)
           from allocation_claims a join payment_claims p
             on p.worker_id = a.worker_id and p.id = a.payment_claim_id
           where a.worker_id = %s and a.work_event_id = %s
             and p.reported_status = 'REPORTED_RECEIVED'""",
        (worker, work_id),
    ).fetchone()
    total = None if unknown_count else known_sum
    (deductions,) = connection.execute(
        "select coalesce(platform_deductions_paise, 0) from work_events where worker_id=%s and id=%s",
        (worker, work_id),
    ).fetchone()
    net_obligation = max(total - int(deductions or 0), 0) if total is not None else None
    outstanding = max(net_obligation - allocated, 0) if net_obligation is not None else None
    overpaid = max(allocated - net_obligation, 0) if net_obligation is not None else 0
    payment_ids = [row[0] for row in connection.execute(
        "select id from payment_claims where worker_id = %s and capture_id = %s order by id",
        (worker, capture_id),
    ).fetchall()]
    allocation_ids = [row[0] for row in connection.execute(
        "select id from allocation_claims where worker_id = %s and capture_id = %s order by id",
        (worker, capture_id),
    ).fetchall()]
    legacy_ids = [row[0] for row in connection.execute(
        "select legacy_transaction_id from payment_claims where worker_id = %s and capture_id = %s and legacy_transaction_id is not null order by id",
        (worker, capture_id),
    ).fetchall()]
    return WorkCaptureResult(
        capture_id=capture_id,
        work_event_id=work_id,
        payment_claim_ids=payment_ids,
        allocation_claim_ids=allocation_ids,
        legacy_transaction_ids=legacy_ids,
        outbox_event_id=outbox_id,
        agreed_amount_paise=total,
        reported_received_paise=allocated,
        outstanding_paise=outstanding,
        overpaid_paise=overpaid,
        data_completeness="COMPLETE" if total is not None else "INCOMPLETE",
    )


def create_work_capture(
    connection: Connection, worker: UUID, body: WorkCaptureCreate
) -> WorkCaptureResult:
    line_ids = {line.id for line in body.line_items}
    payment_ids = {payment.id for payment in body.payments}
    if len(line_ids) != len(body.line_items) or len(payment_ids) != len(body.payments):
        raise Problem(422, "DUPLICATE_ID", "A line or payment was repeated in this capture.")
    if len({allocation.id for allocation in body.allocations}) != len(body.allocations):
        raise Problem(422, "DUPLICATE_ID", "An allocation was repeated in this capture.")
    if any(allocation.payment_claim_id not in payment_ids for allocation in body.allocations):
        raise Problem(422, "UNKNOWN_PAYMENT", "Every allocation must refer to a payment in this capture.")
    if any(allocation.work_line_item_id is not None and allocation.work_line_item_id not in line_ids for allocation in body.allocations):
        raise Problem(422, "UNKNOWN_WORK_LINE", "An allocation refers to a work line outside this capture.")
    payments = {payment.id: payment for payment in body.payments}
    per_payment: dict[UUID, int] = {}
    for allocation in body.allocations:
        payment = payments[allocation.payment_claim_id]
        if payment.reported_status != "REPORTED_RECEIVED":
            raise Problem(422, "PAYMENT_NOT_RECEIVED", "Only reported received payments can be allocated.")
        if payment.financial_class != "WORK_INCOME":
            raise Problem(422, "NOT_WORK_INCOME", "Only a work-income payment can settle a work obligation.")
        per_payment[allocation.payment_claim_id] = per_payment.get(allocation.payment_claim_id, 0) + allocation.allocated_paise
    if any(total > payments[payment_id].amount_paise for payment_id, total in per_payment.items()):
        raise Problem(422, "ALLOCATION_EXCEEDS_PAYMENT", "An allocation cannot exceed its reported payment.")

    agreed, allocated_received, _, _, _ = calculate_settlement(
        body.line_items, body.payments, body.allocations
    )
    if body.platform_settlement is not None and agreed != body.platform_settlement.gross_earnings_paise:
        raise Problem(422, "PLATFORM_GROSS_VALUE_MISMATCH", "The agreed platform work value must equal gross earnings; deductions and net payout remain separate.")
    effective_obligation = max(agreed - body.platform_settlement.deductions_paise, 0) if agreed is not None and body.platform_settlement else agreed
    if effective_obligation is not None and allocated_received > effective_obligation:
        raise Problem(409, "OVERPAYMENT_REVIEW", "Reported payments exceed the work obligation after stated platform deductions; clarify before saving.")

    digest = _hash(body)
    source_id = uuid4()
    outbox_id = uuid4()
    now = datetime.now(UTC)
    with connection.transaction():
        connection.execute("select pg_advisory_xact_lock(hashtextextended(%s::text, 0))", (worker,))
        stream_row=connection.execute(
            "select occupation_code from income_streams where worker_id = %s and id = %s and archived_at is null",
            (worker, body.income_stream_id),
        ).fetchone()
        if stream_row is None:
            raise Problem(404, "STREAM_NOT_FOUND", "Income stream not found.")
        if body.platform_settlement is not None and stream_row[0] != "DELIVERY":
            raise Problem(422, "PLATFORM_SETTLEMENT_OCCUPATION", "Platform settlement details are supported only for a delivery income stream.")
        for line in body.line_items:
            if line.service_id is not None and connection.execute(
                "select 1 from worker_services where worker_id = %s and income_stream_id = %s and id = %s",
                (worker, body.income_stream_id, line.service_id),
            ).fetchone() is None:
                raise Problem(404, "SERVICE_NOT_FOUND", "Service not found in this income stream.")

        (capture_id,) = connection.execute(
            """insert into capture_sessions
                 (worker_id, id, actor_id, source_type, source_record_reference, income_stream_id,
                  captured_at, language, client_request_id, request_hash, processing_status)
               values (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, 'COMMITTED')
               on conflict (worker_id, client_request_id) do nothing returning id""",
            (
                worker, uuid4(), worker, body.envelope.source_type,
                body.envelope.source_record_reference, body.income_stream_id,
                body.envelope.captured_at, body.envelope.language,
                body.envelope.client_request_id, digest,
            ),
        ).fetchone() or (None,)
        if capture_id is None:
            row = connection.execute(
                "select id, request_hash from capture_sessions where worker_id = %s and client_request_id = %s",
                (worker, body.envelope.client_request_id),
            ).fetchone()
            if row is None or row[1] != digest:
                raise Problem(409, "IDEMPOTENCY_CONFLICT", "This capture ID was already used for different information.")
            existing_work = connection.execute(
                "select id from work_events where worker_id = %s and capture_id = %s",
                (worker, row[0]),
            ).fetchone()
            if existing_work is None:
                raise Problem(409, "CAPTURE_INCOMPLETE", "The earlier capture needs support review.")
            existing_outbox = connection.execute(
                "select event_id from stage2_outbox_events where worker_id = %s and aggregate_id = %s and event_type = 'financial.claim.committed' order by created_at limit 1",
                (worker, existing_work[0]),
            ).fetchone()
            if existing_outbox is None:
                raise Problem(409, "CAPTURE_INCOMPLETE", "The earlier capture has no Stage 2 handoff event.")
            return _current_result(connection, worker, row[0], existing_work[0], existing_outbox[0])

        counterparty_id = body.counterparty.id if body.counterparty else None
        if counterparty_id is not None and connection.execute(
            "select 1 from counterparties where worker_id = %s and id = %s",
            (worker, counterparty_id),
        ).fetchone() is None:
            raise Problem(404, "COUNTERPARTY_NOT_FOUND", "Customer not found.")
        if counterparty_id is None and body.counterparty and body.counterparty.display_name:
            counterparty_id = uuid4()
            connection.execute(
                """insert into counterparties (worker_id, id, display_name, phone)
                   values (%s, %s, %s, %s)""",
                (worker, counterparty_id, body.counterparty.display_name.strip(), body.counterparty.phone),
            )

        connection.execute(
            """insert into source_observations
                 (worker_id, id, capture_id, source_type, source_record_reference,
                  raw_content_reference, content_text, parsed_candidate, captured_at)
               values (%s, %s, %s, %s, %s, %s, %s, %s, %s)""",
            (
                worker, source_id, capture_id, body.envelope.source_type,
                body.envelope.source_record_reference, body.envelope.raw_content_reference,
                body.envelope.content_text,
                Jsonb({"candidate": body.envelope.parsed_candidate, "unresolved_fields": body.envelope.unresolved_fields}),
                body.envelope.captured_at,
            ),
        )
        connection.execute(
            """insert into work_events
                 (worker_id, id, income_stream_id, counterparty_id, work_date, completion_status,
                  capture_status, source_observation_id, capture_id, due_date,
                  platform_base_earnings_paise,platform_incentives_paise,platform_gross_earnings_paise,
                  platform_deductions_paise,platform_net_settlement_paise)
               values (%s, %s, %s, %s, %s, %s, 'CONFIRMED', %s, %s, %s, %s, %s, %s, %s, %s)""",
            (worker, body.work_event_id, body.income_stream_id, counterparty_id, body.work_date,
             body.completion_status, source_id, capture_id, body.due_date,
             body.platform_settlement.base_earnings_paise if body.platform_settlement else None,
             body.platform_settlement.incentives_paise if body.platform_settlement else None,
             body.platform_settlement.gross_earnings_paise if body.platform_settlement else None,
             body.platform_settlement.deductions_paise if body.platform_settlement else None,
             body.platform_settlement.net_settlement_paise if body.platform_settlement else None),
        )
        for line in body.line_items:
            connection.execute(
                """insert into work_line_items
                     (worker_id, id, work_event_id, service_id, description, quantity, unit,
                      agreed_amount_paise, field_origin, unit_rate_paise)
                   values (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)""",
                (worker, line.id, body.work_event_id, line.service_id, line.service_label.strip(),
                 line.quantity, line.unit, line.agreed_amount_paise, line.field_origin, line.unit_rate_paise),
            )
        legacy_ids: list[UUID] = []
        for payment in body.payments:
            legacy_id = _legacy_transaction(
                connection, worker, payment,
                description="; ".join(line.service_label.strip() for line in body.line_items)[:120],
                customer_name=body.counterparty.display_name.strip() if body.counterparty and body.counterparty.display_name else None,
                customer_phone=body.counterparty.phone if body.counterparty else None,
                recorded_at=now,
                source="WHATSAPP" if body.envelope.source_type == "WHATSAPP" else "MANUAL",
            )
            connection.execute(
                """insert into payment_claims
                     (worker_id, id, counterparty_id, amount_paise, payment_method, claim_kind,
                      financial_class, reported_status, paid_at, reference, capture_id,
                      source_observation_id, legacy_transaction_id)
                   values (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)""",
                (worker, payment.id, counterparty_id, payment.amount_paise, payment.payment_method,
                 payment.claim_kind, payment.financial_class, payment.reported_status,
                 payment.paid_at, payment.reference, capture_id, source_id, legacy_id),
            )
            if legacy_id:
                legacy_ids.append(legacy_id)
        for allocation in body.allocations:
            connection.execute(
                """insert into allocation_claims
                     (worker_id, id, payment_claim_id, work_event_id, work_line_item_id,
                      allocated_paise, capture_id)
                   values (%s, %s, %s, %s, %s, %s, %s)""",
                (worker, allocation.id, allocation.payment_claim_id, body.work_event_id,
                 allocation.work_line_item_id, allocation.allocated_paise, capture_id),
            )

        payload = {
            "worker_id": str(worker),
            "capture_id": str(capture_id),
            "income_stream_id": str(body.income_stream_id),
            "work_event_id": str(body.work_event_id),
            "work_version": 1,
            "work_date": body.work_date.isoformat() if body.work_date else None,
            "due_date": body.due_date.isoformat() if body.due_date else None,
            "completion_status": body.completion_status,
            "platform_settlement": body.platform_settlement.model_dump(mode="json") if body.platform_settlement else None,
            "line_items": [
                {"id": str(line.id), "service_id": str(line.service_id) if line.service_id else None,
                 "description": line.service_label, "quantity": str(line.quantity) if line.quantity is not None else None,
                 "unit": line.unit, "agreed_amount_paise": line.agreed_amount_paise,
                 "field_origin": line.field_origin}
                for line in body.line_items
            ],
            "payment_claims": [
                {"id": str(payment.id), "amount_paise": payment.amount_paise,
                 "payment_method": payment.payment_method, "claim_kind": payment.claim_kind,
                 "financial_class": payment.financial_class, "reported_status": payment.reported_status,
                 "paid_at": payment.paid_at.isoformat() if payment.paid_at else None,
                 "source_observation_id": str(source_id)}
                for payment in body.payments
            ],
            "allocation_claims": [
                {"id": str(allocation.id), "payment_claim_id": str(allocation.payment_claim_id),
                 "work_line_item_id": str(allocation.work_line_item_id) if allocation.work_line_item_id else None,
                 "allocated_paise": allocation.allocated_paise}
                for allocation in body.allocations
            ],
            "source_observation_ids": [str(source_id)],
            "unresolved_fields": body.envelope.unresolved_fields,
        }
        connection.execute(
            """insert into stage2_outbox_events
                 (event_id, worker_id, event_type, schema_version, aggregate_type, aggregate_id, payload)
               values (%s, %s, 'financial.claim.committed', 1, 'WORK_EVENT', %s, %s)""",
            (outbox_id, worker, body.work_event_id, Jsonb(payload)),
        )
        return _current_result(connection, worker, capture_id, body.work_event_id, outbox_id)


def list_receivables(connection: Connection, worker: UUID) -> list[ReceivableView]:
    rows = connection.execute(
        """with amounts as (
             select worker_id, work_event_id,
                    count(*) filter (where agreed_amount_paise is null) as unknown_lines,
                    coalesce(sum(agreed_amount_paise), 0) as known_total
             from work_line_items where worker_id = %s group by worker_id, work_event_id
           ), paid as (
             select a.worker_id, a.work_event_id,
                    coalesce(sum(a.allocated_paise) filter (where p.reported_status = 'REPORTED_RECEIVED'), 0) as received
             from allocation_claims a join payment_claims p
               on p.worker_id = a.worker_id and p.id = a.payment_claim_id
             where a.worker_id = %s group by a.worker_id, a.work_event_id
           )
           select w.id, w.income_stream_id, c.display_name,
                  (select string_agg(l.description, ', ' order by l.id)
                   from work_line_items l where l.worker_id = w.worker_id and l.work_event_id = w.id),
                  w.work_date, w.completion_status,
                  case when coalesce(a.unknown_lines, 1) = 0 then a.known_total else null end,
                  coalesce(p.received, 0),
                  case when coalesce(a.unknown_lines, 1) = 0
                       then greatest(a.known_total - coalesce(w.platform_deductions_paise, 0) - coalesce(p.received, 0), 0) else null end,
                  (coalesce(a.unknown_lines, 1) = 0)
           from work_events w
           left join amounts a on a.worker_id = w.worker_id and a.work_event_id = w.id
           left join paid p on p.worker_id = w.worker_id and p.work_event_id = w.id
           left join counterparties c on c.worker_id = w.worker_id and c.id = w.counterparty_id
           where w.worker_id = %s and w.completion_status <> 'CANCELLED'
           order by w.work_date desc nulls last, w.created_at desc""",
        (worker, worker, worker),
    ).fetchall()
    result = []
    for row in rows:
        complete = bool(row[9])
        outstanding = row[8]
        if complete and outstanding == 0:
            continue
        result.append(
            ReceivableView(
                work_event_id=row[0], income_stream_id=row[1], counterparty_name=row[2],
                description=row[3] or "Work entry", work_date=row[4], completion_status=row[5],
                agreed_amount_paise=row[6], reported_received_paise=row[7], outstanding_paise=outstanding,
                data_completeness="COMPLETE" if complete else "INCOMPLETE",
            )
        )
    return result


def add_payment_to_work(
    connection: Connection, worker: UUID, work_id: UUID, body: WorkPaymentCreate
) -> WorkCaptureResult:
    """Record a later receipt against an existing obligation without creating new work."""
    payment = body.payment
    if payment.reported_status != "REPORTED_RECEIVED":
        raise Problem(422, "PAYMENT_NOT_RECEIVED", "Only a reported received payment can settle work.")
    if payment.financial_class != "WORK_INCOME":
        raise Problem(422, "NOT_WORK_INCOME", "Only a work-income payment can settle a work obligation.")
    if body.allocated_paise > payment.amount_paise:
        raise Problem(422, "ALLOCATION_EXCEEDS_PAYMENT", "An allocation cannot exceed its reported payment.")

    digest = hashlib.sha256(
        json.dumps(body.model_dump(mode="json"), sort_keys=True, separators=(",", ":")).encode()
        + str(work_id).encode()
    ).hexdigest()
    now = datetime.now(UTC)
    capture_id, source_id, outbox_id = uuid4(), uuid4(), uuid4()
    with connection.transaction():
        connection.execute("select pg_advisory_xact_lock(hashtextextended(%s::text, 0))", (worker,))
        existing = connection.execute(
            "select id, request_hash from capture_sessions where worker_id = %s and client_request_id = %s",
            (worker, body.envelope.client_request_id),
        ).fetchone()
        if existing:
            if existing[1] != digest:
                raise Problem(409, "IDEMPOTENCY_CONFLICT", "This capture ID was already used for different information.")
            row = connection.execute(
                "select income_stream_id from work_events where worker_id = %s and id = %s",
                (worker, work_id),
            ).fetchone()
            outbox = connection.execute(
                "select event_id from stage2_outbox_events where worker_id = %s and aggregate_id = %s and event_type = 'payment.allocation.proposed' and payload->>'capture_id' = %s order by created_at limit 1",
                (worker, work_id, str(existing[0])),
            ).fetchone()
            if row is None or outbox is None:
                raise Problem(409, "CAPTURE_INCOMPLETE", "The earlier capture needs support review.")
            return _current_result(connection, worker, existing[0], work_id, outbox[0])

        work = connection.execute(
            "select income_stream_id, counterparty_id from work_events where worker_id = %s and id = %s and completion_status <> 'CANCELLED' for update",
            (worker, work_id),
        ).fetchone()
        if work is None:
            raise Problem(404, "WORK_NOT_FOUND", "Work event not found.")
        lines = connection.execute(
            "select id, agreed_amount_paise from work_line_items where worker_id = %s and work_event_id = %s",
            (worker, work_id),
        ).fetchall()
        if body.work_line_item_id is not None and body.work_line_item_id not in {line[0] for line in lines}:
            raise Problem(404, "WORK_LINE_NOT_FOUND", "Work line not found.")
        known_total = sum(line[1] or 0 for line in lines)
        complete = all(line[1] is not None for line in lines)
        received = connection.execute(
            """select coalesce(sum(a.allocated_paise), 0) from allocation_claims a
               join payment_claims p on p.worker_id = a.worker_id and p.id = a.payment_claim_id
               where a.worker_id = %s and a.work_event_id = %s and p.reported_status = 'REPORTED_RECEIVED'""",
            (worker, work_id),
        ).fetchone()[0]
        if complete and received + body.allocated_paise > known_total:
            raise Problem(409, "OVERPAYMENT_REVIEW", "Reported payments exceed the agreed work value; clarify before saving.")

        connection.execute(
            """insert into capture_sessions
               (worker_id, id, actor_id, source_type, source_record_reference, income_stream_id,
                captured_at, language, client_request_id, request_hash, processing_status)
               values (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,'COMMITTED')""",
            (worker, capture_id, worker, body.envelope.source_type, body.envelope.source_record_reference,
             work[0], body.envelope.captured_at, body.envelope.language,
             body.envelope.client_request_id, digest),
        )
        connection.execute(
            """insert into source_observations
               (worker_id,id,capture_id,source_type,source_record_reference,raw_content_reference,content_text,parsed_candidate,captured_at)
               values (%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
            (worker, source_id, capture_id, body.envelope.source_type, body.envelope.source_record_reference,
             body.envelope.raw_content_reference, body.envelope.content_text,
             Jsonb({"unresolved_fields": body.envelope.unresolved_fields}), body.envelope.captured_at),
        )
        legacy_id = _legacy_transaction(
            connection, worker, payment, description="Settlement for existing work",
            customer_name=None, customer_phone=None, recorded_at=now,
            source="WHATSAPP" if body.envelope.source_type == "WHATSAPP" else "MANUAL",
        )
        connection.execute(
            """insert into payment_claims
               (worker_id,id,counterparty_id,amount_paise,payment_method,claim_kind,financial_class,
                reported_status,paid_at,reference,capture_id,source_observation_id,legacy_transaction_id)
               values (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
            (worker, payment.id, work[1], payment.amount_paise, payment.payment_method, payment.claim_kind,
             payment.financial_class, payment.reported_status, payment.paid_at, payment.reference,
             capture_id, source_id, legacy_id),
        )
        allocation_id = uuid4()
        connection.execute(
            """insert into allocation_claims
               (worker_id,id,payment_claim_id,work_event_id,work_line_item_id,allocated_paise,capture_id)
               values (%s,%s,%s,%s,%s,%s,%s)""",
            (worker, allocation_id, payment.id, work_id, body.work_line_item_id,
             body.allocated_paise, capture_id),
        )
        payload = {
            "worker_id": str(worker), "capture_id": str(capture_id), "work_event_id": str(work_id),
            "payment_claim_id": str(payment.id), "payment_amount_paise": payment.amount_paise,
            "allocated_paise": body.allocated_paise, "allocation_id": str(allocation_id),
            "source_observation_id": str(source_id), "claim_version": 1,
            "unresolved_fields": body.envelope.unresolved_fields,
        }
        connection.execute(
            """insert into stage2_outbox_events
               (event_id,worker_id,event_type,schema_version,aggregate_type,aggregate_id,payload)
               values (%s,%s,'payment.allocation.proposed',1,'WORK_EVENT',%s,%s)""",
            (outbox_id, worker, work_id, Jsonb(payload)),
        )
        return _current_result(connection, worker, capture_id, work_id, outbox_id)


def create_expense(
    connection: Connection, worker: UUID, body: ExpenseCaptureCreate
) -> SimpleCaptureResult:
    return _create_simple_capture(connection, worker, body, "EXPENSE_CLAIM")


def create_movement(
    connection: Connection, worker: UUID, body: MovementCaptureCreate
) -> SimpleCaptureResult:
    return _create_simple_capture(connection, worker, body, "MOVEMENT")


def _create_simple_capture(connection, worker: UUID, body, target_type: str) -> SimpleCaptureResult:
    """Persist an expense or non-income movement without turning it into work receipts."""
    serialized = body.model_dump(mode="json", by_alias=False)
    digest = hashlib.sha256(
        json.dumps(serialized, sort_keys=True, separators=(",", ":")).encode()
    ).hexdigest()
    request_id = body.envelope.client_request_id
    capture_id, source_id, record_id, outbox_id = uuid4(), uuid4(), uuid4(), uuid4()
    with connection.transaction():
        connection.execute("select pg_advisory_xact_lock(hashtextextended(%s::text, 0))", (worker,))
        existing = connection.execute(
            "select id, request_hash from capture_sessions where worker_id = %s and client_request_id = %s",
            (worker, request_id),
        ).fetchone()
        if existing:
            if existing[1] != digest:
                raise Problem(409, "IDEMPOTENCY_CONFLICT", "This capture ID was already used for different information.")
            table = "expense_claims" if target_type == "EXPENSE_CLAIM" else "money_movements"
            row = connection.execute(
                f"select id from {table} where worker_id = %s and capture_id = %s",
                (worker, existing[0]),
            ).fetchone()
            event = connection.execute(
                "select event_id from stage2_outbox_events where worker_id = %s and aggregate_id = %s and event_type = 'financial.claim.committed' order by created_at limit 1",
                (worker, row[0] if row else UUID(int=0)),
            ).fetchone()
            if row is None or event is None:
                raise Problem(409, "CAPTURE_INCOMPLETE", "The earlier capture needs support review.")
            return SimpleCaptureResult(capture_id=existing[0], record_id=row[0], outbox_event_id=event[0], status="RECORDED")

        stream_id = getattr(body, "income_stream_id", None)
        if stream_id is not None and connection.execute(
            "select 1 from income_streams where worker_id = %s and id = %s and archived_at is null",
            (worker, stream_id),
        ).fetchone() is None:
            raise Problem(404, "STREAM_NOT_FOUND", "Income stream not found.")
        connection.execute(
            """insert into capture_sessions
               (worker_id,id,actor_id,source_type,source_record_reference,income_stream_id,
                captured_at,language,client_request_id,request_hash,processing_status)
               values (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,'COMMITTED')""",
            (worker,capture_id,worker,body.envelope.source_type,body.envelope.source_record_reference,
             stream_id,body.envelope.captured_at,body.envelope.language,request_id,digest),
        )
        connection.execute(
            """insert into source_observations
               (worker_id,id,capture_id,source_type,source_record_reference,raw_content_reference,
                content_text,parsed_candidate,captured_at)
               values (%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
            (worker,source_id,capture_id,body.envelope.source_type,body.envelope.source_record_reference,
             body.envelope.raw_content_reference,body.envelope.content_text,
             Jsonb({"candidate": body.envelope.parsed_candidate,
                    "unresolved_fields": body.envelope.unresolved_fields}),body.envelope.captured_at),
        )
        if target_type == "EXPENSE_CLAIM":
            connection.execute(
                """insert into expense_claims
                   (worker_id,id,income_stream_id,amount_paise,category,description,paid_at,
                    payment_method,capture_id,source_observation_id)
                   values (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
                (worker,record_id,stream_id,body.amount_paise,body.category.strip(),body.description.strip(),
                 body.paid_at,body.payment_method,capture_id,source_id),
            )
            amount, classification, direction = body.amount_paise, "BUSINESS_EXPENSE", "OUT"
        else:
            connection.execute(
                """insert into money_movements
                   (worker_id,id,direction,amount_paise,category,occurred_at,description,
                    capture_id,source_observation_id)
                   values (%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
                (worker,record_id,body.direction,body.amount_paise,body.category,body.occurred_at,
                 body.description,capture_id,source_id),
            )
            amount, classification, direction = body.amount_paise, body.category, body.direction
        payload = {
            "worker_id": str(worker), "capture_id": str(capture_id), "target_type": target_type,
            "target_id": str(record_id), "amount_paise": amount, "classification": classification,
            "direction": direction, "income_stream_id": str(stream_id) if stream_id else None,
            "source_observation_id": str(source_id), "claim_version": 1,
        }
        connection.execute(
            """insert into stage2_outbox_events
               (event_id,worker_id,event_type,schema_version,aggregate_type,aggregate_id,payload)
               values (%s,%s,'financial.claim.committed',1,%s,%s,%s)""",
            (outbox_id,worker,target_type,record_id,Jsonb(payload)),
        )
    return SimpleCaptureResult(capture_id=capture_id,record_id=record_id,outbox_event_id=outbox_id,status="RECORDED")


def attach_evidence(
    connection: Connection,
    files_root: Path,
    worker: UUID,
    data: bytes,
    file_name: str,
    target_type: str,
    target_id: UUID,
    claim_version: int | None,
    assertion: str | None,
) -> EvidenceAttachResult:
    if not data or len(data) > 20_000_000:
        raise Problem(413, "EVIDENCE_TOO_LARGE", "Evidence must be smaller than 20 MB.")
    media_type = files.content_type(data)
    if media_type is None:
        raise Problem(422, "UNSUPPORTED_EVIDENCE", "Upload a readable image or PDF.")
    clean_name = Path(file_name.replace("\\", "/")).name[:240]
    if not clean_name or clean_name in {".", ".."}:
        clean_name = "supporting-file"
    current_version: int | None = None
    if target_type == "WORK_EVENT":
        row = connection.execute(
            "select version from work_events where worker_id = %s and id = %s",
            (worker, target_id),
        ).fetchone()
        current_version = row[0] if row else None
    elif target_type == "PAYMENT_CLAIM":
        row = connection.execute(
            "select version from payment_claims where worker_id = %s and id = %s",
            (worker, target_id),
        ).fetchone()
        current_version = row[0] if row else None
    elif target_type == "EXPENSE_CLAIM":
        row = connection.execute(
            "select version from expense_claims where worker_id = %s and id = %s",
            (worker, target_id),
        ).fetchone()
        current_version = row[0] if row else None
    elif target_type == "MOVEMENT":
        current_version = 1 if connection.execute(
            "select 1 from money_movements where worker_id = %s and id = %s", (worker, target_id)
        ).fetchone() else None
    elif target_type == "LINE_ITEM":
        row = connection.execute(
            """select w.version from work_line_items l join work_events w
               on w.worker_id = l.worker_id and w.id = l.work_event_id
               where l.worker_id = %s and l.id = %s""",
            (worker, target_id),
        ).fetchone()
        current_version = row[0] if row else None
    if current_version is None:
        raise Problem(404, "CLAIM_NOT_FOUND", "The claim for this evidence was not found.")
    version = current_version if claim_version is None else claim_version
    if version != current_version:
        raise Problem(409, "CLAIM_VERSION_CHANGED", "Review the latest claim before attaching evidence.")

    fingerprint = hashlib.sha256(data).hexdigest()
    path = files_root / str(worker) / fingerprint
    existed_before = path.exists()
    evidence_id = uuid4()
    link_id = uuid4()
    outbox_id = uuid4()
    try:
        with connection.transaction():
            connection.execute(
                """insert into evidence_items
                   (worker_id,id,fingerprint,file_name,content_type,byte_size,submitted_by)
                   values (%s,%s,%s,%s,%s,%s,%s) on conflict (worker_id,fingerprint) do nothing""",
                (worker, evidence_id, fingerprint, clean_name, media_type, len(data), worker),
            )
            (evidence_id,) = connection.execute(
                "select id from evidence_items where worker_id = %s and fingerprint = %s",
                (worker, fingerprint),
            ).fetchone()
            existing = connection.execute(
                """select id from evidence_links where worker_id = %s and evidence_id = %s
                   and target_type = %s and target_id = %s and claim_version = %s
                   and assertion is not distinct from %s""",
                (worker, evidence_id, target_type, target_id, version, assertion),
            ).fetchone()
            files.save(connection, files_root, worker, fingerprint, data)
            if existing:
                link_id = existing[0]
                outbox = connection.execute(
                    """select event_id from stage2_outbox_events where worker_id = %s
                       and event_type = 'evidence.attached' and payload->>'evidence_link_id' = %s
                       order by created_at limit 1""",
                    (worker, str(link_id)),
                ).fetchone()
                if outbox:
                    return EvidenceAttachResult(
                        evidence_id=evidence_id, evidence_link_id=link_id, fingerprint=fingerprint,
                        target_type=target_type, target_id=target_id, claim_version=version,
                        outbox_event_id=outbox[0],
                    )
            else:
                connection.execute(
                    """insert into evidence_links
                       (worker_id,id,evidence_id,target_type,target_id,assertion,claim_version)
                       values (%s,%s,%s,%s,%s,%s,%s)""",
                    (worker, link_id, evidence_id, target_type, target_id, assertion, version),
                )
            payload = {
                "worker_id": str(worker), "evidence_id": str(evidence_id),
                "evidence_link_id": str(link_id), "target_type": target_type,
                "target_id": str(target_id), "claim_version": version,
                "fingerprint": fingerprint,
            }
            connection.execute(
                """insert into stage2_outbox_events
                   (event_id,worker_id,event_type,schema_version,aggregate_type,aggregate_id,payload)
                   values (%s,%s,'evidence.attached',1,%s,%s,%s)""",
                (outbox_id, worker, target_type, target_id, Jsonb(payload)),
            )
        return EvidenceAttachResult(
            evidence_id=evidence_id, evidence_link_id=link_id, fingerprint=fingerprint,
            target_type=target_type, target_id=target_id, claim_version=version,
            outbox_event_id=outbox_id,
        )
    except Exception:
        if not existed_before:
            path.unlink(missing_ok=True)
        raise
