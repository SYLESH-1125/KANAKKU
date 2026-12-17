"""Versioned, explainable reconciliation over immutable Stage 1 observations.

This is a minimum TrustGraph: relational edges and deterministic findings, not a fraud score.
"""
from __future__ import annotations

import hashlib
import json
from datetime import UTC, date, datetime
from decimal import Decimal
from pathlib import Path
from typing import Any
from uuid import NAMESPACE_URL, UUID, uuid4, uuid5

from psycopg import Connection
from psycopg import Error as PsycopgError
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb
from psycopg_pool import ConnectionPool, PoolClosed, PoolTimeout

from app.ingestion.documents.receipt_file import read_lines
from app.ingestion.documents.receipt_parser import parse_receipt
from app.services.files import read as read_file

SCHEMA_VERSION = 1
RUBRIC_VERSION = "PAE-1"
_ENGINE_VERSION = "rapidocr-receipt-parser-v1"


def _one(connection: Connection, query: str, params: tuple[Any, ...] = ()) -> Any:
    with connection.cursor(row_factory=dict_row) as cursor:
        return cursor.execute(query, params).fetchone()


def _all(connection: Connection, query: str, params: tuple[Any, ...] = ()) -> list[Any]:
    with connection.cursor(row_factory=dict_row) as cursor:
        return cursor.execute(query, params).fetchall()


def _json(value: Any) -> Any:
    if isinstance(value, UUID):
        return str(value)
    if isinstance(value, datetime):
        return value.isoformat()
    if isinstance(value, date):
        return value.isoformat()
    return value


def process_one(connection: Connection, files_root: Path) -> bool:
    """Claim and atomically process one durable outbox event; safe across worker concurrency."""
    event = None
    try:
        with connection.transaction():
            event = _one(connection,
                """select event_id,worker_id,event_type,schema_version,aggregate_type,aggregate_id,payload
                   from stage2_outbox_events
                   where status in ('PENDING','FAILED','PROCESSING') and available_at <= now()
                     and (status <> 'PROCESSING' or locked_at < now() - interval '2 minutes')
                   order by created_at for update skip locked limit 1""",
            )
            if not event:
                return False
            connection.execute(
                """update stage2_outbox_events set status='PROCESSING', locked_at=now(),
                   attempts=attempts+1,last_error=null where event_id=%s""", (event["event_id"],)
            )
            if event["schema_version"] != SCHEMA_VERSION:
                raise ValueError("UNSUPPORTED_EVENT_SCHEMA")
            if event["event_type"] in {"financial.claim.committed", "financial.claim.corrected", "financial.claim.voided", "payment.allocation.proposed"}:
                if event["aggregate_type"] == "WORK_EVENT":
                    _reconcile_work(connection, files_root, event)
                else:
                    _reconcile_simple_claim(connection, event)
            elif event["event_type"] == "evidence.attached":
                _process_evidence(connection, files_root, event["worker_id"], event["payload"])
                _reconcile_evidence_target(connection, event["worker_id"], event["payload"])
            elif event["event_type"] == "counterparty.responded":
                _process_response(connection, event)
                _reconcile_aggregate(connection, event["worker_id"], event["aggregate_type"], event["aggregate_id"])
            elif event["event_type"] == "source.observation.imported":
                _normalize_import(connection, event)
            elif event["event_type"] == "financial.reconciliation.updated":
                pass  # Stage 3/4-facing notification: consumed by downstream workers, no self-loop.
            elif event["event_type"] == "cash.origin.proposed":
                _process_cash_origin(connection,event)
            connection.execute(
                """update stage2_outbox_events set status='DELIVERED',delivered_at=now(),
                   locked_at=null,last_error=null,completed_schema_version=%s where event_id=%s""",
                (SCHEMA_VERSION, event["event_id"]),
            )
        return True
    except (PsycopgError, ValueError, KeyError, TypeError, OSError, IndexError, RuntimeError) as exc:
        # The failed event's transaction has rolled back. Store a bounded diagnostic separately.
        if event:
            attempt = connection.execute(
                "select attempts from stage2_outbox_events where event_id=%s", (event["event_id"],)
            ).fetchone()
            count = (attempt[0] if attempt else 0) + 1
            connection.execute(
                """update stage2_outbox_events set status='FAILED',locked_at=null,
                   available_at=now() + (%s * interval '1 second'),last_error=%s,
                   last_error_code=%s where event_id=%s""",
                (min(2**min(count, 8), 300), str(exc)[:500], type(exc).__name__[:80], event["event_id"]),
            )
        return True


def consume_available(pool: ConnectionPool, files_root: Path, limit: int = 50) -> int:
    count = 0
    while count < limit:
        with pool.connection() as connection:
            connection.autocommit = True
            worked = process_one(connection, files_root)
            connection.autocommit = False
        if not worked:
            break
        count += 1
    return count


def run_worker(pool: ConnectionPool, files_root: Path, stop: Any) -> None:
    while not stop.is_set():
        try:
            if not consume_available(pool, files_root, limit=20):
                stop.wait(0.5)
        except PoolClosed:
            return
        except PoolTimeout:
            stop.wait(1)


def _normalize_source(connection: Connection, worker: UUID, source_id: UUID | None) -> UUID | None:
    if not source_id:
        return None
    existing = connection.execute(
        "select id from stage2_normalized_observations where worker_id=%s and source_observation_id=%s",
        (worker, source_id),
    ).fetchone()
    if existing:
        return existing[0]
    row = connection.execute(
        """select source_type,source_record_reference,captured_at,parsed_candidate,content_text
           from source_observations where worker_id=%s and id=%s""", (worker, source_id)
    ).fetchone()
    if not row:
        raise ValueError("SOURCE_OBSERVATION_NOT_FOUND")
    source_type, record_reference, captured, candidate, text = row
    row_data = candidate if isinstance(candidate, dict) else {}
    payment = row_data.get("candidate", row_data)
    if not isinstance(payment, dict):
        payment = {}
    source_reference = payment.get("reference") or row_data.get("reference")
    amount = payment.get("amount_paise") if isinstance(payment, dict) else None
    direction = payment.get("direction") if isinstance(payment, dict) else None
    occurred_at = None
    raw_date = payment.get("date") or row_data.get("date")
    if isinstance(raw_date, str):
        try:
            occurred_at = datetime.fromisoformat(raw_date)
        except ValueError:
            occurred_at = None
    provider = "CSV_IMPORT" if source_type == "CSV" else source_type
    normalized_id = uuid4()
    connection.execute(
        """insert into stage2_normalized_observations
           (worker_id,id,source_observation_id,source_record_reference,source_provider,source_type,environment,
            source_reference,amount_paise,currency,direction,occurred_at,captured_at,
            authentication_status,payload,limitations)
           values (%s,%s,%s,%s,%s,%s,'USER_SUPPLIED',%s,%s,'INR',%s,%s,%s,'UNAUTHENTICATED',%s,%s)""",
        (worker, normalized_id, source_id, record_reference, provider, source_type, source_reference, amount,
         direction if direction in {"IN", "OUT"} else None, occurred_at, captured,
         Jsonb({"text_present": bool(text), "parsed": row_data}),
         Jsonb(["Self-reported/imported content; issuer and authenticity not independently validated."])),
    )
    return normalized_id


def _link_payment_sources(connection: Connection, worker: UUID, work_id: UUID, version: int,
                          claim_id: UUID, identity_id: UUID, amount: int,
                          evidence_rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Relate observations to a claim-scoped identity without treating them as new receipts.

    A user-uploaded receipt is anchored by its explicit evidence link. A CSV row can
    establish the *same reported movement* only when that anchored receipt has the
    same nonempty reference, amount and incoming successful direction. This is an
    identity decision, never issuer authentication or proof of economic purpose.
    """
    links: list[dict[str, Any]] = []
    for evidence in evidence_rows:
        normalized = _one(connection,
            "select id from stage2_normalized_observations where worker_id=%s and evidence_id=%s",
            (worker, evidence["evidence_id"]))
        if not normalized:
            continue
        good = evidence["amount_paise"] == amount and evidence["direction"] == "IN" and evidence["payment_status"] == "SUCCESS"
        relation = "REPRESENTS" if good else "CONTRADICTS"
        connection.execute(
            """insert into stage2_payment_observation_links
               (worker_id,payment_identity_id,normalized_observation_id,relationship,basis)
               values (%s,%s,%s,%s,%s) on conflict do nothing""",
            (worker, identity_id, normalized["id"], relation,
             Jsonb({"basis": "evidence_attached_to_claim", "claim_id": str(claim_id), "claim_version": version})))
        links.append({"observation_id": str(normalized["id"]), "relationship": relation,
                      "basis": "evidence_attached_to_claim"})
        reference = evidence["transaction_reference"]
        if not good or not reference:
            continue
        # The same reference attached to two different payment claims is ambiguous.
        competing = _all(connection,
            """select distinct eo.claim_id from stage2_evidence_observations eo
               where eo.worker_id=%s and eo.claim_type='PAYMENT_CLAIM' and eo.claim_id<>%s
                 and eo.transaction_reference=%s and eo.amount_paise=%s""",
            (worker, claim_id, reference, amount))
        imported = _all(connection,
            """select id from stage2_normalized_observations
               where worker_id=%s and source_type='CSV' and source_reference=%s
                 and amount_paise=%s and direction='IN'""",
            (worker, reference, amount))
        for observation in imported:
            relationship = "POSSIBLY_SAME_AS" if competing else "REPRESENTS"
            connection.execute(
                """insert into stage2_payment_observation_links
                   (worker_id,payment_identity_id,normalized_observation_id,relationship,basis)
                   values (%s,%s,%s,%s,%s) on conflict do nothing""",
                (worker, identity_id, observation["id"], relationship,
                 Jsonb({"basis": "attached_receipt_and_csv_exact_reference_amount_direction",
                        "reference": reference, "issuer_authenticated": False})))
            decision = _one(connection,
                """select decision_state from stage2_payment_observation_links where worker_id=%s
                   and payment_identity_id=%s and normalized_observation_id=%s and relationship=%s""",
                (worker, identity_id, observation["id"], relationship))
            rejected = decision and decision["decision_state"] == "REJECTED"
            links.append({"observation_id": str(observation["id"]), "relationship": "REJECTED_MATCH" if rejected else relationship,
                          "basis": "attached_receipt_and_csv_exact_reference_amount_direction"})
            if relationship == "REPRESENTS" and not rejected:
                connection.execute(
                    """update stage2_payment_identities set status='ESTABLISHED',
                       matching_basis='CROSS_SOURCE_REFERENCE_USER_SUPPLIED'
                       where worker_id=%s and id=%s and status<>'ESTABLISHED'""",
                    (worker, identity_id))
        if competing and imported:
            _finding(connection, worker, work_id, version, "CONTEXTUAL_ANOMALY", "AMBIGUOUS_PAYMENT_REFERENCE",
                     "The same receipt reference is attached to multiple payment claims. The bank row is only a possible match.",
                     [str(claim_id), *[str(row["claim_id"]) for row in competing]],
                     ["Equal references in user-supplied sources do not resolve two competing claims."])
            _action(connection, worker, "PAYMENT_CLAIM", claim_id, version, "REVIEW_PAYMENT_MATCH",
                    "AMBIGUOUS_PAYMENT_REFERENCE", "Review which recorded payment the imported row describes.",
                    ["Inspect both claims", "Correct a mistaken claim", "Keep separate pending stronger evidence"])
    return links


def reject_payment_match(connection: Connection, worker: UUID, identity_id: UUID,
                         observation_id: UUID, note: str) -> dict[str, Any]:
    """Withdraw one CSV-to-payment identity decision without deleting the source."""
    with connection.transaction():
        row = _one(connection,
            """select l.decision_state,n.source_type from stage2_payment_observation_links l
               join stage2_normalized_observations n on n.worker_id=l.worker_id and n.id=l.normalized_observation_id
               where l.worker_id=%s and l.payment_identity_id=%s and l.normalized_observation_id=%s
                 and l.relationship='REPRESENTS' for update of l""",
            (worker, identity_id, observation_id))
        if not row or row["source_type"] != "CSV":
            raise ValueError("A matching imported observation was not found for this worker")
        if row["decision_state"] == "REJECTED":
            return {"payment_identity_id": str(identity_id), "observation_id": str(observation_id),
                    "status": "REJECTED", "idempotent": True}
        connection.execute(
            """update stage2_payment_observation_links set decision_state='REJECTED'
               where worker_id=%s and payment_identity_id=%s and normalized_observation_id=%s and relationship='REPRESENTS'""",
            (worker, identity_id, observation_id))
        connection.execute(
            """insert into stage2_relationships(worker_id,id,from_type,from_id,relationship,to_type,to_id,status,provenance)
               values (%s,%s,'SOURCE_OBSERVATION',%s,'REJECTED_MATCH','PAYMENT_IDENTITY',%s,'WORKER_REVIEWED',%s)
               on conflict do nothing""",
            (worker, uuid4(), observation_id, identity_id,
             Jsonb({"reason": note[:500], "original_match_retained": True})))
        active = _one(connection,
            """select count(*) active_count from stage2_payment_observation_links l
               join stage2_normalized_observations n on n.worker_id=l.worker_id and n.id=l.normalized_observation_id
               where l.worker_id=%s and l.payment_identity_id=%s and l.relationship='REPRESENTS'
                 and l.decision_state='ACTIVE' and n.source_type='CSV'""",
            (worker, identity_id))
        if active["active_count"] == 0:
            connection.execute(
                """update stage2_payment_identities set status='UNRESOLVED',matching_basis='WORKER_REJECTED_SOURCE_MATCH',
                   assessment_version=assessment_version+1 where worker_id=%s and id=%s""",
                (worker, identity_id))
        works = _all(connection,
            """select distinct a.work_event_id from stage2_payment_claim_links l
               join allocation_claims a on a.worker_id=l.worker_id and a.payment_claim_id=l.payment_claim_id
               where l.worker_id=%s and l.payment_identity_id=%s""", (worker, identity_id))
        for work in works:
            _reconcile_aggregate(connection, worker, "WORK_EVENT", work["work_event_id"])
    return {"payment_identity_id": str(identity_id), "observation_id": str(observation_id),
            "status": "REJECTED", "idempotent": False}


def _reconcile_work(connection: Connection, files_root: Path, event: dict[str, Any]) -> None:
    worker, work_id = event["worker_id"], event["aggregate_id"]
    work = _one(connection,
        """select w.version,w.income_stream_id,w.completion_status,w.work_date,
                  w.platform_base_earnings_paise,w.platform_incentives_paise,w.platform_gross_earnings_paise,
                  w.platform_deductions_paise,w.platform_net_settlement_paise,
                  i.occupation_code,i.label
           from work_events w join income_streams i on i.worker_id=w.worker_id and i.id=w.income_stream_id
           where w.worker_id=%s and w.id=%s""", (worker, work_id)
    )
    if not work:
        # Import-only or void events may refer to a non-work aggregate.
        if event["event_type"] == "financial.claim.committed":
            raise ValueError("WORK_AGGREGATE_NOT_FOUND")
        return
    lines = _all(connection,
        """select id,description,quantity,unit,agreed_amount_paise,unit_rate_paise from work_line_items
           where worker_id=%s and work_event_id=%s order by id""", (worker, work_id)
    )
    payments = _all(connection,
        """select p.id,p.amount_paise,p.payment_method,p.claim_kind,p.financial_class,
                  p.reported_status,p.paid_at,p.reference,p.source_observation_id,p.version,
                  coalesce(sum(a.allocated_paise),0) allocated
           from payment_claims p left join allocation_claims a
             on a.worker_id=p.worker_id and a.payment_claim_id=p.id and a.work_event_id=%s
           where p.worker_id=%s and (p.id in (select payment_claim_id from allocation_claims where worker_id=%s and work_event_id=%s)
                or p.claim_kind='ADVANCE')
           group by p.worker_id,p.id order by p.id""",
        (work_id, worker, worker, work_id)
    )
    source_ids = connection.execute(
        """select source_observation_id from work_events where worker_id=%s and id=%s and source_observation_id is not null
           union select distinct source_observation_id from payment_claims where worker_id=%s
           and id in (select payment_claim_id from allocation_claims where worker_id=%s and work_event_id=%s)
           and source_observation_id is not null""",
        (worker, work_id, worker, worker, work_id),
    ).fetchall()
    for (source_id,) in source_ids:
        normalized = _normalize_source(connection, worker, source_id)
        connection.execute(
            """insert into stage2_relationships(worker_id,id,from_type,from_id,relationship,to_type,to_id,status,provenance)
               values (%s,%s,'SOURCE_OBSERVATION',%s,'ASSERTS','WORK_EVENT',%s,'DECLARED',%s)
               on conflict do nothing""",
            (worker, uuid4(), source_id, work_id, Jsonb({"stage": 1, "source_type": "worker_capture"})),
        )
        if normalized is None:
            raise ValueError("NORMALIZATION_FAILED")

    agreed_known = all(line["agreed_amount_paise"] is not None for line in lines)
    work_value = sum(int(line["agreed_amount_paise"] or 0) for line in lines) if agreed_known else None
    receipts = 0
    assessment_by_payment: dict[str, dict[str, Any]] = {}
    for payment in payments:
        # A payment identity is claim-scoped until an external unique reference proves equivalence.
        # No amount/date-only merge is allowed.
        claim_id = payment["id"]
        claim_link=connection.execute("select payment_identity_id from stage2_payment_claim_links where worker_id=%s and payment_claim_id=%s",(worker,claim_id)).fetchone()
        identity = connection.execute(
            "select id,amount_paise from stage2_payment_identities where worker_id=%s and reference_namespace=%s and reference_value=%s and amount_paise=%s order by created_at limit 1",
            (worker, "WORKER_REPORTED", payment["reference"], payment["amount_paise"]),
        ).fetchone() if payment["reference"] else None
        conflicting_identity=connection.execute(
            "select id,amount_paise from stage2_payment_identities where worker_id=%s and reference_namespace=%s and reference_value=%s order by created_at limit 1",
            (worker,"WORKER_REPORTED",payment["reference"]),
        ).fetchone() if payment["reference"] else None
        ref_conflict=bool(not identity and conflicting_identity and conflicting_identity[1]!=payment["amount_paise"])
        if claim_link:
            canonical_id=claim_link[0]
        elif identity:
            canonical_id = identity[0]
            connection.execute(
                """update stage2_payment_identities set status='CANDIDATE',assessment_version=assessment_version+1
                   where worker_id=%s and id=%s""", (worker, canonical_id)
            )
        else:
            canonical_id = uuid4()
            connection.execute(
                """insert into stage2_payment_identities
                   (worker_id,id,status,matching_basis,reference_namespace,reference_value,amount_paise,
                    direction,first_occurred_at) values (%s,%s,%s,%s,%s,%s,%s,'IN',%s)""",
                (worker, canonical_id, "UNRESOLVED" if ref_conflict or not payment["reference"] else "CANDIDATE",
                 "REFERENCE_CONFLICT_NEW_IDENTITY" if ref_conflict else ("WORKER_DECLARED_REFERENCE_CANDIDATE" if payment["reference"] else "CLAIM_SCOPED_NO_EXTERNAL_ID"),
                 "WORKER_REPORTED" if payment["reference"] else None, payment["reference"], payment["amount_paise"], payment["paid_at"]),
            )
        if ref_conflict:
            _finding(connection, worker, work_id, work["version"], "CONTRADICTION", "PAYMENT_REFERENCE_CONFLICT",
                     "A repeated reference is associated with different amounts. The records were kept as separate payment identities.",
                     [str(conflicting_identity[0]), str(claim_id)], ["A worker-reported reference is not issuer-authenticated."])
        connection.execute("insert into stage2_payment_claim_links(worker_id,payment_claim_id,payment_identity_id) values (%s,%s,%s) on conflict(worker_id,payment_claim_id) do nothing",(worker,claim_id,canonical_id))
        # A customer reply can arrive before this aggregate is first assessed.
        # Link it on every pass so out-of-order outbox delivery converges.
        responses = connection.execute(
            """select r.id from confirmation_responses r join confirmation_requests q
                 on q.worker_id=r.worker_id and q.id=r.request_id
                where q.worker_id=%s and q.target_type='PAYMENT_CLAIM' and q.target_id=%s""",
            (worker,claim_id),
        ).fetchall()
        for (response_id,) in responses:
            connection.execute(
                """insert into stage2_relationships(worker_id,id,from_type,from_id,relationship,to_type,to_id,status,provenance)
                   values (%s,%s,'COUNTERPARTY_RESPONSE',%s,'POSSIBLY_SAME_AS','PAYMENT_IDENTITY',%s,'LIMITED_ASSERTION',%s)
                   on conflict do nothing""",
                (worker,uuid4(),response_id,canonical_id,
                 Jsonb({"auth_level":"SCOPED_ANONYMOUS_LINK","payment_claim_id":str(claim_id),
                        "not_independent_payment_proof":True})),
            )
        # Attach exact matching normalized observation if it carries the same source reference.
        if payment["source_observation_id"]:
            normalized_id = _normalize_source(connection, worker, payment["source_observation_id"])
            connection.execute(
                """insert into stage2_payment_observation_links(worker_id,payment_identity_id,normalized_observation_id,relationship,basis)
                   values (%s,%s,%s,'REPRESENTS',%s) on conflict do nothing""",
                (worker, canonical_id, normalized_id, Jsonb({"basis": "same_stage1_payment_claim", "claim_id": str(claim_id)})),
            )
        received = payment["reported_status"] == "REPORTED_RECEIVED" and payment["financial_class"] in {"WORK_INCOME", "OTHER_INCOME", "REIMBURSEMENT"}
        if received:
            receipts += int(payment["allocated"])
        evidence_rows = _all(connection,
            """select eo.id,eo.evidence_id,eo.amount_paise,eo.payment_status,eo.transaction_reference,eo.discrepancies,eo.direction
               from stage2_evidence_observations eo join evidence_links el on el.worker_id=eo.worker_id and el.id=eo.evidence_link_id
               where eo.worker_id=%s and el.target_type='PAYMENT_CLAIM' and el.target_id=%s and el.claim_version=%s""",
            (worker, claim_id, payment.get("version", 1))
        )
        source_links = _link_payment_sources(connection, worker, work_id, work["version"],
                                             claim_id, canonical_id, int(payment["amount_paise"]), evidence_rows)
        identity_state = _one(connection,
            "select status,matching_basis from stage2_payment_identities where worker_id=%s and id=%s",
            (worker, canonical_id))
        matching_evidence = [e for e in evidence_rows if e["amount_paise"] == payment["amount_paise"] and e["payment_status"] == "SUCCESS" and e["direction"] == "IN"]
        mismatched = [e for e in evidence_rows if e["amount_paise"] and e["amount_paise"] != payment["amount_paise"]]
        pae = {"payment_occurrence": 1 if received else 0,
               "attribution": 1 if received else 0,
               "economic_purpose": 1 if payment["financial_class"] == "WORK_INCOME" else 0,
               "support_status": "DECLARED_ONLY"}
        if matching_evidence:
            # User-supplied screenshots corroborate a claim only with limitations; not issuer verified.
            pae.update(payment_occurrence=2, support_status="LIMITED_CORROBORATION")
            connection.execute(
                """update stage2_integrity_findings set status='RESOLVED',resolved_at=now()
                   where worker_id=%s and aggregate_id=%s and aggregate_version=%s and reason_code='PAYMENT_SUPPORT_MISSING'
                     and record_ids @> %s and status='OPEN'""",
                (worker,work_id,work["version"],Jsonb([str(claim_id)])),
            )
            connection.execute(
                """update income_inbox_actions set status='RESOLVED',updated_at=now()
                   where worker_id=%s and related_type='PAYMENT_CLAIM' and related_id=%s
                     and reason_code='PAYMENT_SUPPORT_MISSING' and status='OPEN'""",
                (worker,claim_id),
            )
        if mismatched:
            pae.update(support_status="CONFLICTED")
            _finding(connection, worker, work_id, work["version"], "CONTRADICTION", "EVIDENCE_AMOUNT_MISMATCH",
                     "The attached document shows a different amount from the worker's payment claim.",
                     [str(claim_id), *[str(item["id"]) for item in mismatched]], ["OCR can misread amounts; review both values."])
            _action(connection, worker, "PAYMENT_CLAIM", claim_id, work["version"], "REVIEW_EVIDENCE_MISMATCH",
                    "EVIDENCE_AMOUNT_MISMATCH", "The attached document and recorded payment amount differ. Review both values; neither was changed.",
                    ["Confirm worker claim", "Correct claim with revision", "Attach clearer evidence"])
        elif not matching_evidence:
            _finding(connection, worker, work_id, work["version"], "EVIDENCE_GAP", "PAYMENT_SUPPORT_MISSING",
                     "This received amount is currently supported by the worker's declaration only.", [str(claim_id)],
                     ["Cash declarations can be valid; missing digital evidence is not a negative finding."])
            _action(connection, worker, "PAYMENT_CLAIM", claim_id, work["version"], "ADD_SUPPORTING_EVIDENCE",
                    "PAYMENT_SUPPORT_MISSING", "This receipt is recorded. Optional supporting information may help explain its source.",
                    ["Attach a receipt", "Request customer response", "Keep declaration as is"])
        assessment_by_payment[str(claim_id)] = {"claim_id": str(claim_id), "payment_identity_id": str(canonical_id),
            "payment_identity_status": identity_state["status"], "payment_matching_basis": identity_state["matching_basis"],
            "amount_paise": int(payment["allocated"]), "claim_amount_paise": int(payment["amount_paise"]),
            "method": payment["payment_method"], "status": payment["reported_status"], "financial_class": payment["financial_class"],
            "allocated_paise": int(payment["allocated"]), "evidence_dimensions": pae,
            "evidence_observations":[{"observation_id":str(e["id"]),"amount_paise":e["amount_paise"],"status":e["payment_status"],
                "direction":e["direction"],"reference":e["transaction_reference"],"discrepancies":e["discrepancies"]} for e in evidence_rows],
            "source_relationships": source_links,
            "source_observation_id": str(payment["source_observation_id"]) if payment["source_observation_id"] else None}

    expenses = _all(connection,
        """select id,amount_paise,category,description,paid_at,version from expense_claims
           where worker_id=%s and income_stream_id=%s order by paid_at nulls last,id""",
        (worker, work["income_stream_id"]),
    )
    findings = _all(connection,
        "select reason_code,category,explanation,record_ids,limitations from stage2_integrity_findings where worker_id=%s and aggregate_id=%s and aggregate_version=%s and status='OPEN' order by reason_code",
        (worker, work_id, work["version"])
    )
    total_payments = sum(v["allocated_paise"] for v in assessment_by_payment.values() if v["status"] == "REPORTED_RECEIVED" and v["financial_class"] in {"WORK_INCOME","OTHER_INCOME","REIMBURSEMENT"})
    if work["occupation_code"] == "DAIRY":
        for line in lines:
            if line["quantity"] is not None and line["unit_rate_paise"] is not None and line["agreed_amount_paise"] is not None:
                calculated = int(Decimal(line["quantity"]) * line["unit_rate_paise"])
                if calculated != line["agreed_amount_paise"]:
                    _finding(connection, worker, work_id, work["version"], "CONTEXTUAL_ANOMALY", "DAIRY_QUANTITY_RATE_MISMATCH",
                             "The declared quantity multiplied by its unit rate differs from the agreed line amount.",
                             [str(line["id"])], ["Quality adjustments or other agreed changes may explain the difference."])
                    _action(connection, worker, "LINE_ITEM", line["id"], work["version"], "REVIEW_QUANTITY_RATE",
                            "DAIRY_QUANTITY_RATE_MISMATCH", "Review the quantity, rate and agreed amount for this supply.",
                            ["Confirm values", "Add adjustment context", "Propose correction"])
    platform_net = work["platform_net_settlement_paise"]
    if platform_net is not None and total_payments > platform_net:
        _finding(connection, worker, work_id, work["version"], "CONTRADICTION", "PLATFORM_RECEIPT_EXCEEDS_NET_SETTLEMENT",
                 "Reported receipts exceed the platform's stated net settlement. Gross earnings are not added again.",
                 [str(work_id), *assessment_by_payment.keys()],
                 ["Check whether a receipt belongs to another job, includes a separate incentive, or reflects a claim error."])
        _action(connection, worker, "WORK_EVENT", work_id, work["version"], "REVIEW_PLATFORM_SETTLEMENT",
                "PLATFORM_RECEIPT_EXCEEDS_NET_SETTLEMENT", "The recorded receipts are greater than the stated net payout.",
                ["Review settlement components", "Propose a correction", "Add context"])
    findings = _all(connection,
        "select reason_code,category,explanation,record_ids,limitations from stage2_integrity_findings where worker_id=%s and aggregate_id=%s and aggregate_version=%s and status='OPEN' order by reason_code",
        (worker, work_id, work["version"]),
    )
    review_responses = _all(connection,
        """select r.id,r.action_id,r.related_version,r.choice,r.note,r.created_at,a.related_type,a.related_id
           from income_inbox_action_responses r
           join income_inbox_actions a on a.worker_id=r.worker_id and a.id=r.action_id
           where r.worker_id=%s and (
             (a.related_type='WORK_EVENT' and a.related_id=%s) or
             (a.related_type='PAYMENT_CLAIM' and a.related_id in
               (select payment_claim_id from allocation_claims where worker_id=%s and work_event_id=%s))
           ) order by r.created_at,r.id""",
        (worker, work_id, worker, work_id),
    )
    supported = sum(v["allocated_paise"] for v in assessment_by_payment.values() if v["evidence_dimensions"]["support_status"] == "LIMITED_CORROBORATION")
    snapshot = {
        "snapshot_id": str(uuid4()), "schema_version": 1, "worker_id": str(worker), "aggregate_type": "WORK_EVENT",
        "work_event_id": str(work_id), "aggregate_version": work["version"], "assessment_version": RUBRIC_VERSION,
        "occupation": work["occupation_code"], "income_stream": work["label"], "work_date": _json(work["work_date"]),
        "completion_status": work["completion_status"], "work_value_paise": work_value,
        "platform_settlement": ({"base_earnings_paise":work["platform_base_earnings_paise"],
            "incentives_paise":work["platform_incentives_paise"],"gross_earnings_paise":work["platform_gross_earnings_paise"],
            "deductions_paise":work["platform_deductions_paise"],"net_settlement_paise":work["platform_net_settlement_paise"],
            "counted_receipt_basis":"NET_SETTLEMENT_ONLY"} if work["platform_gross_earnings_paise"] is not None else None),
        "reported_received_paise": total_payments,
        "net_work_value_paise": max(work_value - int(work["platform_deductions_paise"] or 0), 0) if work_value is not None else None,
        "outstanding_paise": max(work_value-int(work["platform_deductions_paise"] or 0)-total_payments,0) if work_value is not None else None,
        "expenses_paise": None, "income_stream_expenses": [{"expense_claim_id":str(e["id"]),"amount_paise":e["amount_paise"],
            "category":e["category"],"description":e["description"],"paid_at":_json(e["paid_at"]),"version":e["version"]} for e in expenses],
        "expense_period_total_paise": None, "expense_period_note": "Expenses are exposed as separate claims; no assessment period was selected, so no misleading total is computed.",
        "work_lines": [{"line_item_id":str(line["id"]),"description":line["description"],
            "quantity":str(line["quantity"]) if line["quantity"] is not None else None,"unit":line["unit"],
            "unit_rate_paise":line["unit_rate_paise"],"agreed_amount_paise":line["agreed_amount_paise"]} for line in lines],
        "payment_claims": list(assessment_by_payment.values()),
        "worker_review_responses": [{"response_id":str(r["id"]),"action_id":str(r["action_id"]),
            "related_type":r["related_type"],"related_id":str(r["related_id"]),"related_version":r["related_version"],
            "choice":r["choice"],"note":r["note"],"recorded_at":_json(r["created_at"])} for r in review_responses],
        "canonical_payment_identity_caveat": "Exact matching reference, amount and direction across an attached receipt and imported row can establish one reported payment identity. User-supplied sources do not establish issuer authenticity or verified income; equal amounts and dates alone never merge claims.",
        "evidence_coverage": {"unique_received_paise": total_payments, "strongly_supported_paise": 0,
            "limited_support_paise": supported,
            "declared_only_paise": max(total_payments-supported,0), "coverage_ratio": (supported/total_payments if total_payments else None)},
        "findings": [{"reason_code":f["reason_code"],"category":f["category"],"explanation":f["explanation"],"record_ids":f["record_ids"],"limitations":f["limitations"]} for f in findings],
        "assessment_status": "ASSESSED_WITH_LIMITATIONS" if total_payments else "DECLARED_OR_PENDING",
        "limitations": ["Stage 2 deterministic assessment is not an income certification, fraud probability, credit score, or lender decision.",
            "Worker declarations and user-supplied images are not independently issuer-verified."],
    }
    prior_assessment = _one(connection,
        """select id from stage2_assessments where worker_id=%s and aggregate_type='WORK_EVENT'
           and aggregate_id=%s and aggregate_version=%s""", (worker, work_id, work["version"]))
    assessment_id = prior_assessment["id"] if prior_assessment else uuid4()
    connection.execute(
        """insert into stage2_assessments(worker_id,id,aggregate_type,aggregate_id,aggregate_version,schema_version,rubric_version,snapshot)
           values (%s,%s,'WORK_EVENT',%s,%s,1,%s,%s) on conflict(worker_id,aggregate_type,aggregate_id,aggregate_version)
           do update set snapshot=excluded.snapshot,created_at=now()""",
        (worker, assessment_id, work_id, work["version"], RUBRIC_VERSION, Jsonb(snapshot)),
    )
    connection.execute(
        """insert into stage2_relationships(worker_id,id,from_type,from_id,relationship,to_type,to_id,status,provenance)
           values (%s,%s,'WORK_EVENT',%s,'HAS_ASSESSMENT','ASSESSMENT',%s,'DETERMINISTIC',%s) on conflict do nothing""",
        (worker, uuid4(), work_id, assessment_id, Jsonb({"rubric": RUBRIC_VERSION})),
    )
    # Evidence and imported observations can change the assessment without changing
    # the worker claim version. Publish each distinct assessment once, while duplicate
    # delivery of an unchanged event remains idempotent.
    assessment_content = {key: value for key, value in snapshot.items() if key != "snapshot_id"}
    assessment_digest = hashlib.sha256(json.dumps(assessment_content, sort_keys=True, default=str).encode()).hexdigest()
    snapshot_event_id=uuid5(NAMESPACE_URL,f"kanakku:reconciliation:{worker}:{work_id}:{work['version']}:{assessment_digest}")
    connection.execute(
        """insert into stage2_outbox_events(event_id,worker_id,event_type,schema_version,aggregate_type,aggregate_id,payload)
           values (%s,%s,'financial.reconciliation.updated',1,'WORK_EVENT',%s,%s) on conflict(event_id) do nothing""",
        (snapshot_event_id,worker,work_id,Jsonb({"worker_id":str(worker),"work_event_id":str(work_id),
           "aggregate_version":work["version"],"assessment_schema_version":1,"rubric_version":RUBRIC_VERSION,
           "assessment_digest":assessment_digest,
           "snapshot_reference":{"aggregate_type":"WORK_EVENT","aggregate_id":str(work_id),"version":work["version"]}})),
    )


def _process_evidence(connection: Connection, files_root: Path, worker: UUID, payload: dict[str, Any]) -> None:
    evidence_id = UUID(payload["evidence_id"])
    link_id = UUID(payload["evidence_link_id"])
    row = _one(connection,
        """select e.fingerprint,e.file_name,l.target_type,l.target_id,l.claim_version
           from evidence_items e join evidence_links l on l.worker_id=e.worker_id and l.evidence_id=e.id
           where e.worker_id=%s and e.id=%s and l.id=%s""",
        (worker, evidence_id, link_id),
    )
    if not row:
        raise ValueError("EVIDENCE_LINK_NOT_FOUND")
    if row["target_type"] == "PAYMENT_CLAIM":
        reused = _all(connection,
            """select l.target_id,p.amount_paise,a.work_event_id,w.version
               from evidence_links l
               join payment_claims p on p.worker_id=l.worker_id and p.id=l.target_id
               join allocation_claims a on a.worker_id=p.worker_id and a.payment_claim_id=p.id
               join work_events w on w.worker_id=a.worker_id and w.id=a.work_event_id
               where l.worker_id=%s and l.evidence_id=%s and l.target_type='PAYMENT_CLAIM'
                 and l.target_id<>%s order by l.created_at limit 20""",
            (worker, evidence_id, row["target_id"]))
        current = _one(connection,
            """select p.amount_paise,a.work_event_id,w.version from payment_claims p
               join allocation_claims a on a.worker_id=p.worker_id and a.payment_claim_id=p.id
               join work_events w on w.worker_id=a.worker_id and w.id=a.work_event_id
               where p.worker_id=%s and p.id=%s order by a.work_event_id limit 1""",
            (worker, row["target_id"]))
        if current and reused:
            incompatible = any(other["amount_paise"] != current["amount_paise"] for other in reused)
            _finding(connection, worker, current["work_event_id"], current["version"],
                     "CONTRADICTION" if incompatible else "CONTEXTUAL_ANOMALY", "EVIDENCE_REUSED_ACROSS_CLAIMS",
                     "The same uploaded file is linked to multiple payment claims. Review whether they describe one movement; no income was merged or added.",
                     [str(row["target_id"]), *[str(other["target_id"]) for other in reused]],
                     ["A repeated file hash indicates shared content, not fabricated evidence or issuer authenticity."])
            _action(connection, worker, "PAYMENT_CLAIM", row["target_id"], current["version"],
                    "REVIEW_REUSED_EVIDENCE", "EVIDENCE_REUSED_ACROSS_CLAIMS",
                    "This document is attached to another payment. Confirm whether these are separate receipts or the same movement.",
                    ["Inspect both claims", "Correct a duplicated claim", "Add distinct source information"])
    raw = read_file(files_root, worker, row["fingerprint"])
    lines = read_lines(raw)
    parsed = parse_receipt(lines, today=datetime.now(UTC).date())
    raw_text = "\n".join(x.text for x in lines)
    observed_method = "UPI" if "upi" in raw_text.casefold() else (
        "BANK" if any(term in raw_text.casefold() for term in ("imps", "neft", "rtgs", "bank")) or parsed.reference else None
    )
    payment = None
    if row["target_type"] == "PAYMENT_CLAIM":
        payment = _one(connection,
            "select amount_paise,reported_status,payment_method,reference,version from payment_claims where worker_id=%s and id=%s",
            (worker,row["target_id"]),
        )
    discrepancies: list[dict[str, Any]] = []
    uncertainties: list[str] = []
    if parsed.amount_paise is None: uncertainties.append("amount_unreadable_or_ambiguous")
    if parsed.received is None: uncertainties.append("payment_direction_unclear")
    if parsed.outcome == "UNKNOWN": uncertainties.append("payment_status_unclear")
    if payment and parsed.amount_paise is not None and parsed.amount_paise != payment["amount_paise"]:
        discrepancies.append({"field":"amount_paise","claim":payment["amount_paise"],"observation":parsed.amount_paise})
    if payment and payment["reference"] and parsed.reference and parsed.reference != payment["reference"]:
        discrepancies.append({"field":"transaction_reference","claim":payment["reference"],"observation":parsed.reference})
    if payment and parsed.received is False:
        discrepancies.append({"field":"payment_direction","claim":"IN","observation":"OUT"})
    if payment and parsed.outcome in {"FAILED","PENDING"} and payment["reported_status"] == "REPORTED_RECEIVED":
        discrepancies.append({"field":"payment_status","claim":payment["reported_status"],"observation":parsed.outcome})
    normalized_id = uuid4()
    connection.execute(
        """insert into stage2_normalized_observations(worker_id,id,evidence_id,source_provider,source_type,environment,
            source_reference,issuer_context,authentication_status,amount_paise,currency,direction,settlement_status,
            occurred_at,captured_at,worker_beneficiary,purpose,reference_namespace,payload,limitations)
           values (%s,%s,%s,'RapidOCR','OCR','USER_SUPPLIED',%s,%s,'UNAUTHENTICATED',%s,'INR',%s,%s,%s,now(),%s,'payment evidence',%s,%s,%s) on conflict(worker_id,evidence_id) do nothing""",
        (worker,normalized_id,evidence_id,parsed.reference,row["file_name"],parsed.amount_paise,
         "IN" if parsed.received else None,parsed.outcome,parsed.paid_on,parsed.received,
         parsed.reference,Jsonb({"payer":parsed.payer,"payee":parsed.payee,"method":observed_method}),
         Jsonb(["User-supplied document; OCR observation and content hash do not establish issuer authenticity."])),
    )
    connection.execute(
        """insert into stage2_evidence_observations(worker_id,id,evidence_id,evidence_link_id,claim_type,claim_id,claim_version,
           engine,engine_version,raw_text,amount_paise,direction,payment_method,payment_status,transaction_reference,
           observed_payer,observed_payee,occurred_at,uncertainty,discrepancies)
           values (%s,%s,%s,%s,%s,%s,%s,'RapidOCR',%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
           on conflict(worker_id,evidence_link_id,engine_version) do update set raw_text=excluded.raw_text,
           amount_paise=excluded.amount_paise,payment_status=excluded.payment_status,discrepancies=excluded.discrepancies""",
        (worker,uuid4(),evidence_id,link_id,row["target_type"],row["target_id"],row["claim_version"],_ENGINE_VERSION,
         raw_text[:10000],parsed.amount_paise,"IN" if parsed.received else None,
         observed_method,parsed.outcome,parsed.reference,parsed.payer,parsed.payee,
         datetime.combine(parsed.paid_on,datetime.min.time(),tzinfo=UTC) if parsed.paid_on else None,
         Jsonb(uncertainties),Jsonb(discrepancies)),
    )
    connection.execute(
        """insert into stage2_relationships(worker_id,id,from_type,from_id,relationship,to_type,to_id,status,provenance)
           values (%s,%s,'EVIDENCE',%s,'SUPPORTS','CLAIM',%s,%s,%s) on conflict do nothing""",
        (worker,uuid4(),evidence_id,row["target_id"],"CONTRADICTS" if discrepancies else "POTENTIAL_SUPPORT",
         Jsonb({"engine":_ENGINE_VERSION,"observed_amount_paise":parsed.amount_paise,"not_authenticity_verified":True})),
    )
    if discrepancies:
        _action(connection,worker,row["target_type"],row["target_id"],row["claim_version"],"REVIEW_EVIDENCE_MISMATCH",
                "EVIDENCE_OBSERVATION_MISMATCH","The document reading conflicts with the saved claim. Both values are preserved for review.",
                ["Confirm existing claim", "Correct with a new revision", "Upload clearer evidence"])


def _process_response(connection: Connection,event:dict[str,Any])->None:
    payload=event["payload"]
    response=_one(connection,
        "select response,answers,request_id from confirmation_responses where worker_id=%s and id=%s",
        (event["worker_id"],UUID(payload["responseId"])),
    )
    if not response: raise ValueError("CUSTOMER_RESPONSE_NOT_FOUND")
    target_type = payload.get("targetType", "WORK_EVENT")
    work_id = UUID(payload.get("workEventId", payload["targetId"]))
    connection.execute(
        """insert into stage2_relationships(worker_id,id,from_type,from_id,relationship,to_type,to_id,status,provenance)
           values (%s,%s,'COUNTERPARTY_RESPONSE',%s,%s,%s,%s,'CUSTOMER_ASSERTED',%s) on conflict do nothing""",
        (event["worker_id"],uuid4(),UUID(payload["responseId"]),"CONTRADICTS" if response["response"] in {"DISPUTED","NOT_PAID","NOT_COMPLETED"} else "ASSERTS",
         target_type, UUID(payload["targetId"]),Jsonb({"auth_level":"SCOPED_ANONYMOUS_LINK","claim_version":payload.get("claimVersion"),"not_independent_payment_proof":True,"answers":response["answers"]})),
    )
    if target_type == "PAYMENT_CLAIM":
        identity = _one(connection,
            "select payment_identity_id from stage2_payment_claim_links where worker_id=%s and payment_claim_id=%s",
            (event["worker_id"], UUID(payload["targetId"])))
        if identity:
            connection.execute(
                """insert into stage2_relationships(worker_id,id,from_type,from_id,relationship,to_type,to_id,status,provenance)
                   values (%s,%s,'COUNTERPARTY_RESPONSE',%s,'POSSIBLY_SAME_AS','PAYMENT_IDENTITY',%s,'LIMITED_ASSERTION',%s)
                   on conflict do nothing""",
                (event["worker_id"],uuid4(),UUID(payload["responseId"]),identity["payment_identity_id"],
                 Jsonb({"auth_level":"SCOPED_ANONYMOUS_LINK","payment_claim_id":payload["targetId"],
                        "not_independent_payment_proof":True})),
            )
    if response["response"] in {"DISPUTED","NOT_PAID","NOT_COMPLETED"}:
        work_version = _one(connection,"select version from work_events where worker_id=%s and id=%s",
                            (event["worker_id"],work_id))
        _finding(connection,event["worker_id"],work_id,int(work_version["version"] if work_version else 1),"CONTRADICTION","CUSTOMER_DISPUTE",
                 "A customer response disputes part of the worker's claim. The original claim remains unchanged.",[str(payload["responseId"])],
                 ["A scoped link response is a customer assertion, not issuer-verified payment evidence."])
        _action(connection,event["worker_id"],"WORK_EVENT",work_id,int(work_version["version"] if work_version else 1),"REVIEW_CUSTOMER_DISPUTE","CUSTOMER_DISPUTE",
                "A customer disagreed with this record. Review the response and add a correction or supporting context.",
                ["Review response", "Propose correction", "Add clarification"])


def _normalize_import(connection:Connection,event:dict[str,Any])->None:
    worker=event["worker_id"]
    source_id=UUID(event["payload"]["source_observation_id"])
    normalized=_normalize_source(connection,worker,source_id)
    row=connection.execute("select parsed_candidate from source_observations where worker_id=%s and id=%s",(worker,source_id)).fetchone()
    candidate=row[0] if row and isinstance(row[0],dict) else {}
    # Imported rows stay unclassified. A source-scoped reference can only create a candidate.
    reference=candidate.get("reference") if isinstance(candidate,dict) else None
    connection.execute(
        """insert into income_inbox_actions(worker_id,id,source_stage,related_type,related_id,related_version,
           action_type,reason_code,explanation,resolutions)
           values (%s,%s,'STAGE1','SOURCE_OBSERVATION',%s,1,'CLASSIFY_IMPORTED_MOVEMENT','IMPORT_NEEDS_REVIEW',
           'Imported movement is an observation only. Confirm its purpose before treating it as income.',%s) on conflict do nothing""",
        (worker,uuid4(),source_id,Jsonb(["Classify as business receipt", "Personal or own-account movement", "Keep unclassified"])),
    )
    if reference and normalized:
        matches=connection.execute("""select id from stage2_normalized_observations
            where worker_id=%s and source_reference=%s and id<>%s
              and amount_paise is not distinct from %s and direction is not distinct from %s""",
            (worker,reference,normalized,candidate.get("amount_paise"),candidate.get("direction"))).fetchall()
        if matches:
            # Candidate relationship, never merge from reference alone across source namespaces.
            _finding(connection,worker,source_id,1,"CONTEXTUAL_ANOMALY","IMPORT_REFERENCE_MATCH_CANDIDATE",
                     "An imported reference resembles another observation. A reviewer must confirm whether these describe one movement.",[str(source_id),*[str(x[0]) for x in matches]],
                     ["References from unrelated providers may collide; no records were merged."])
        # An import arriving after a receipt must reassess the affected work. The
        # worker claim remains the only counted receipt; the CSV row stays an observation.
        works = _all(connection,
            """select distinct a.work_event_id from stage2_evidence_observations eo
               join allocation_claims a on a.worker_id=eo.worker_id and a.payment_claim_id=eo.claim_id
               where eo.worker_id=%s and eo.claim_type='PAYMENT_CLAIM'
                 and eo.transaction_reference=%s and eo.amount_paise=%s""",
            (worker, reference, candidate.get("amount_paise")))
        for work in works:
            _reconcile_aggregate(connection, worker, "WORK_EVENT", work["work_event_id"])


def _reconcile_simple_claim(connection: Connection, event: dict[str, Any]) -> None:
    worker=event["worker_id"]
    payload=event["payload"]
    target_type=event["aggregate_type"]
    target_id=event["aggregate_id"]
    source_id=UUID(payload["source_observation_id"])
    normalized_id=_normalize_source(connection,worker,source_id)
    if target_type=="EXPENSE_CLAIM":
        row=connection.execute("select amount_paise,category,description,income_stream_id,version from expense_claims where worker_id=%s and id=%s",(worker,target_id)).fetchone()
        if not row: raise ValueError("EXPENSE_CLAIM_NOT_FOUND")
        amount,category,description,stream_id,version=row
        direction="OUT"
        classification="BUSINESS_EXPENSE"
    elif target_type=="MOVEMENT":
        row=connection.execute("select direction,amount_paise,category,description from money_movements where worker_id=%s and id=%s",(worker,target_id)).fetchone()
        if not row: raise ValueError("MONEY_MOVEMENT_NOT_FOUND")
        direction,amount,category,description=row
        version=int(payload.get("claim_version",1));stream_id=None
        classification=category
        if category in {"UNKNOWN","PERSONAL_TRANSFER","OWN_TRANSFER","CASH_DEPOSIT","CASH_WITHDRAWAL","LOAN","COLLECTED_FOR_OTHER"}:
            _action(connection,worker,"MOVEMENT",target_id,version,"CLASSIFY_NON_INCOME_MOVEMENT","MOVEMENT_PURPOSE_REVIEW",
                    "This money movement is recorded separately and is not counted as work income. Confirm its purpose if known.",
                    ["Keep as non-income movement","Add context","Keep unclassified"])
    else:
        raise ValueError("UNSUPPORTED_FINANCIAL_AGGREGATE")
    snapshot={"snapshot_id":str(uuid4()),"schema_version":1,"aggregate_type":target_type,"aggregate_id":str(target_id),
        "aggregate_version":version,"assessment_version":RUBRIC_VERSION,"worker_id":str(worker),"amount_paise":int(amount),
        "classification":classification,"direction":direction,"description":description,"income_stream_id":str(stream_id) if stream_id else None,
        "source_observation_id":str(source_id),"normalized_observation_id":str(normalized_id),
        "income_recognition":"NOT_ADDED_TO_EARNED_INCOME_TOTAL","limitations":["Stage 1 classification remains a reported claim; assessment does not independently verify it."]}
    connection.execute(
        """insert into stage2_assessments(worker_id,id,aggregate_type,aggregate_id,aggregate_version,schema_version,rubric_version,snapshot)
           values (%s,%s,%s,%s,%s,1,%s,%s) on conflict(worker_id,aggregate_type,aggregate_id,aggregate_version)
           do update set snapshot=excluded.snapshot,created_at=now()""",
        (worker,uuid4(),target_type,target_id,version,RUBRIC_VERSION,Jsonb(snapshot)),
    )


def propose_cash_origin(connection: Connection, worker: UUID, body: dict[str, Any]) -> dict[str, Any]:
    deposit_id=UUID(str(body["deposit_movement_id"]))
    request_id=UUID(str(body["client_request_id"]))
    allocations=body["allocations"]
    if not allocations or len(allocations)>50:
        raise ValueError("Provide between 1 and 50 cash receipt allocations")
    normalized=[]
    for item in allocations:
        payment_id=UUID(str(item["payment_claim_id"]))
        amount=int(item["amount_paise"])
        if amount<=0: raise ValueError("Cash origin allocations must be positive")
        normalized.append((payment_id,amount))
    merged:dict[UUID,int]={}
    for payment_id,amount in normalized: merged[payment_id]=merged.get(payment_id,0)+amount
    digest=hashlib.sha256(json.dumps({"deposit":str(deposit_id),"allocations":[(str(k),v) for k,v in sorted(merged.items(),key=lambda x:str(x[0]))]},separators=(",",":"),sort_keys=True).encode()).hexdigest()
    proposal_id=uuid4(); event_id=uuid4()
    with connection.transaction():
        connection.execute("select id from workers where id=%s for update",(worker,))
        existing=connection.execute("select id,request_hash from stage2_cash_origin_proposals where worker_id=%s and client_request_id=%s",(worker,request_id)).fetchone()
        if existing:
            if existing[1]!=digest: raise ValueError("This request ID was already used for a different cash origin proposal")
            proposal_id=existing[0]
            rows=connection.execute("select source_payment_claim_id,amount_paise from stage2_cash_origin_allocations where worker_id=%s and proposal_id=%s order by id",(worker,proposal_id)).fetchall()
            return {"proposal_id":str(proposal_id),"status":"PROPOSED","allocations":[{"payment_claim_id":str(r[0]),"amount_paise":r[1]} for r in rows]}
        deposit=connection.execute("select amount_paise,direction,category from money_movements where worker_id=%s and id=%s",(worker,deposit_id)).fetchone()
        if not deposit or deposit[1]!="IN" or deposit[2]!="CASH_DEPOSIT": raise ValueError("Target must be an incoming cash deposit owned by this worker")
        prior=(connection.execute("select coalesce(sum(a.amount_paise),0) from stage2_cash_origin_allocations a join stage2_cash_origin_proposals p on p.worker_id=a.worker_id and p.id=a.proposal_id where a.worker_id=%s and p.deposit_movement_id=%s and a.status<>'REJECTED'",(worker,deposit_id)).fetchone()[0])
        if sum(merged.values())+prior>deposit[0]: raise ValueError("Proposed cash origins exceed the deposit amount")
        for payment_id,amount in merged.items():
            payment=connection.execute("select amount_paise,payment_method,reported_status,financial_class from payment_claims where worker_id=%s and id=%s",(worker,payment_id)).fetchone()
            if not payment or payment[1]!="CASH" or payment[2]!="REPORTED_RECEIVED" or payment[3]!="WORK_INCOME":
                raise ValueError("Only received cash work-income claims can be proposed as deposit origins")
            allocated=connection.execute("select coalesce(sum(amount_paise),0) from stage2_cash_origin_allocations where worker_id=%s and source_payment_claim_id=%s and status<>'REJECTED'",(worker,payment_id)).fetchone()[0]
            if allocated+amount>payment[0]: raise ValueError("A cash receipt portion cannot be allocated more than once")
        connection.execute("insert into stage2_cash_origin_proposals(worker_id,id,deposit_movement_id,client_request_id,request_hash,created_by) values (%s,%s,%s,%s,%s,%s)",(worker,proposal_id,deposit_id,request_id,digest,worker))
        for payment_id,amount in merged.items():
            connection.execute("insert into stage2_cash_origin_allocations(worker_id,id,proposal_id,source_payment_claim_id,amount_paise) values (%s,%s,%s,%s,%s)",(worker,uuid4(),proposal_id,payment_id,amount))
        payload={"worker_id":str(worker),"proposal_id":str(proposal_id),"deposit_movement_id":str(deposit_id),"allocations":[{"payment_claim_id":str(k),"amount_paise":v} for k,v in merged.items()],"relationship_status":"WORKER_PROPOSED"}
        connection.execute("insert into stage2_outbox_events(event_id,worker_id,event_type,schema_version,aggregate_type,aggregate_id,payload) values (%s,%s,'cash.origin.proposed',1,'CASH_ORIGIN_PROPOSAL',%s,%s)",(event_id,worker,proposal_id,Jsonb(payload)))
    return {"proposal_id":str(proposal_id),"status":"PROPOSED","allocations":[{"payment_claim_id":str(k),"amount_paise":v} for k,v in merged.items()],"outbox_event_id":str(event_id)}


def _process_cash_origin(connection:Connection,event:dict[str,Any])->None:
    payload=event["payload"];worker=event["worker_id"]
    for item in payload.get("allocations",[]):
        connection.execute(
            """insert into stage2_relationships(worker_id,id,from_type,from_id,relationship,to_type,to_id,status,provenance)
               values (%s,%s,'MONEY_MOVEMENT',%s,'PROPOSED_ORIGIN_OF','PAYMENT_CLAIM',%s,'WORKER_PROPOSED',%s) on conflict do nothing""",
            (worker,uuid4(),UUID(payload["deposit_movement_id"]),UUID(item["payment_claim_id"]),Jsonb({"proposal_id":payload["proposal_id"],"amount_paise":item["amount_paise"],"not_independent_proof":True})),
        )


def _reconcile_aggregate(connection:Connection,worker:UUID,aggregate_type:str,aggregate_id:UUID)->None:
    if aggregate_type == "WORK_EVENT":
        # Use latest relevant event-shaped payload as the aggregate version source.
        row=connection.execute("select id from work_events where worker_id=%s and id=%s",(worker,aggregate_id)).fetchone()
        if row:
            fake={"worker_id":worker,"aggregate_id":aggregate_id,"event_type":"financial.claim.committed"}
            _reconcile_work(connection,Path("."),fake)


def _reconcile_evidence_target(connection:Connection,worker:UUID,payload:dict[str,Any])->None:
    target_type=payload["target_type"]
    target_id=UUID(payload["target_id"])
    if target_type=="WORK_EVENT":
        work_id=target_id
    elif target_type=="LINE_ITEM":
        row=connection.execute("select work_event_id from work_line_items where worker_id=%s and id=%s",(worker,target_id)).fetchone()
        work_id=row[0] if row else None
    elif target_type=="PAYMENT_CLAIM":
        row=connection.execute("select work_event_id from allocation_claims where worker_id=%s and payment_claim_id=%s order by work_event_id limit 1",(worker,target_id)).fetchone()
        work_id=row[0] if row else None
    else:
        work_id=None
    if work_id:
        _reconcile_aggregate(connection,worker,"WORK_EVENT",work_id)


def _finding(connection:Connection,worker:UUID,aggregate_id:UUID,version:int,category:str,code:str,explanation:str,ids:list[str],limitations:list[str])->None:
    connection.execute(
        """insert into stage2_integrity_findings(worker_id,id,aggregate_type,aggregate_id,aggregate_version,category,reason_code,explanation,record_ids,limitations)
           values (%s,%s,'WORK_EVENT',%s,%s,%s,%s,%s,%s,%s) on conflict do nothing""",
        (worker,uuid4(),aggregate_id,version,category,code,explanation,Jsonb(ids),Jsonb(limitations)),
    )


def _action(connection:Connection,worker:UUID,related_type:str,related_id:UUID,version:int,action_type:str,reason:str,explanation:str,resolutions:list[str])->None:
    connection.execute(
        """insert into income_inbox_actions(worker_id,id,source_stage,related_type,related_id,related_version,action_type,reason_code,explanation,resolutions)
           values (%s,%s,'STAGE2',%s,%s,%s,%s,%s,%s,%s) on conflict do nothing""",
        (worker,uuid4(),related_type,related_id,version,action_type,reason,explanation,Jsonb(resolutions)),
    )


def latest_snapshot(connection:Connection,worker:UUID,work_id:UUID)->dict[str,Any]|None:
    row=connection.execute("""select snapshot from stage2_assessments where worker_id=%s and aggregate_type='WORK_EVENT'
        and aggregate_id=%s order by aggregate_version desc,created_at desc limit 1""",(worker,work_id)).fetchone()
    return row[0] if row else None


def list_inbox(connection:Connection,worker:UUID)->list[dict[str,Any]]:
    rows=_all(connection,"""select id,source_stage,related_type,related_id,related_version,action_type,reason_code,explanation,resolutions,status,created_at
       from income_inbox_actions where worker_id=%s and status in ('OPEN','IN_PROGRESS') order by created_at desc limit 200""",
        (worker,))
    result = []
    for row in rows:
        item = {k: _json(v) for k, v in row.items()}
        work_id = row["related_id"] if row["related_type"] == "WORK_EVENT" else None
        if row["related_type"] == "PAYMENT_CLAIM":
            linked = _one(connection,
                """select work_event_id from allocation_claims where worker_id=%s and payment_claim_id=%s
                   order by work_event_id limit 1""", (worker, row["related_id"]))
            work_id = linked["work_event_id"] if linked else None
            payment_version = _one(connection,
                "select version from payment_claims where worker_id=%s and id=%s",
                (worker, row["related_id"]))
            item["target_claim_version"] = payment_version["version"] if payment_version else None
        elif row["related_type"] == "LINE_ITEM":
            linked = _one(connection,
                "select work_event_id from work_line_items where worker_id=%s and id=%s",
                (worker, row["related_id"]))
            work_id = linked["work_event_id"] if linked else None
        item["work_event_id"] = str(work_id) if work_id else None
        result.append(item)
    return result


def answer_inbox_action(connection:Connection,worker:UUID,action_id:UUID,request_id:UUID,choice:str,note:str|None,version:int)->dict[str,Any]:
    allowed={"KEEP_DECLARATION","ADD_EVIDENCE","PROPOSE_CORRECTION","REQUEST_HELP"}
    if choice not in allowed: raise ValueError("Unsupported action resolution")
    with connection.transaction():
        existing=connection.execute("select action_id,choice,note from income_inbox_action_responses where worker_id=%s and client_request_id=%s",(worker,request_id)).fetchone()
        if existing:
            if existing[0]!=action_id or existing[1]!=choice or existing[2]!=note: raise ValueError("This response request ID was already used for different information")
            return {"action_id":str(action_id),"status":"RECORDED","idempotent":True}
        action=connection.execute("select related_version,status,related_type,related_id,reason_code from income_inbox_actions where worker_id=%s and id=%s for update",(worker,action_id)).fetchone()
        if not action: raise ValueError("Inbox action was not found")
        if action[0]!=version: raise ValueError("Action version has changed; refresh before responding")
        if action[1] not in {"OPEN","IN_PROGRESS"}: raise ValueError("Inbox action is already closed")
        response_id=uuid4()
        connection.execute("insert into income_inbox_action_responses(worker_id,id,action_id,client_request_id,related_version,choice,note) values (%s,%s,%s,%s,%s,%s,%s)",(worker,response_id,action_id,request_id,version,choice,(note or "")[:500] or None))
        material_reasons = {"EVIDENCE_AMOUNT_MISMATCH", "EVIDENCE_OBSERVATION_MISMATCH", "CUSTOMER_DISPUTE",
                            "PAYMENT_REFERENCE_CONFLICT", "PLATFORM_RECEIPT_EXCEEDS_NET_SETTLEMENT"}
        # A worker may stand by a declaration, but that statement alone cannot
        # erase contradictory OCR or customer information.
        new_status="RESOLVED" if choice=="KEEP_DECLARATION" and action[4] not in material_reasons else "IN_PROGRESS"
        connection.execute("update income_inbox_actions set status=%s,updated_at=now() where worker_id=%s and id=%s",(new_status,worker,action_id))
        work_id = None
        if action[2] == "WORK_EVENT":
            work_id = action[3]
        elif action[2] == "PAYMENT_CLAIM":
            row = connection.execute("select work_event_id from allocation_claims where worker_id=%s and payment_claim_id=%s order by work_event_id limit 1",(worker,action[3])).fetchone()
            work_id = row[0] if row else None
        if work_id:
            _reconcile_aggregate(connection,worker,"WORK_EVENT",work_id)
            snapshot = latest_snapshot(connection,worker,work_id) or {}
            update_id = uuid5(NAMESPACE_URL,f"kanakku:worker-review:{worker}:{request_id}")
            connection.execute(
                """insert into stage2_outbox_events(event_id,worker_id,event_type,schema_version,aggregate_type,aggregate_id,payload)
                   values (%s,%s,'financial.reconciliation.updated',1,'WORK_EVENT',%s,%s) on conflict(event_id) do nothing""",
                (update_id,worker,work_id,Jsonb({"worker_id":str(worker),"work_event_id":str(work_id),
                    "aggregate_version":snapshot.get("aggregate_version"),"snapshot_id":snapshot.get("snapshot_id"),
                    "schema_version":snapshot.get("schema_version",1),"trigger":"worker_inbox_response",
                    "response_id":str(response_id),"action_id":str(action_id)})),
            )
    return {"action_id":str(action_id),"response_id":str(response_id),"status":new_status,"claim_changed":False}


def list_outbox_status(connection:Connection,worker:UUID)->list[dict[str,Any]]:
    rows=connection.execute("""select event_id,event_type,aggregate_type,aggregate_id,schema_version,status,attempts,created_at,delivered_at,last_error_code
        from stage2_outbox_events where worker_id=%s order by created_at desc limit 100""",(worker,)).fetchall()
    return [{"event_id":str(r[0]),"event_type":r[1],"aggregate_type":r[2],"aggregate_id":str(r[3]),"schema_version":r[4],"status":r[5],"attempts":r[6],"created_at":_json(r[7]),"delivered_at":_json(r[8]),"last_error_code":r[9]} for r in rows]


def list_relationships(connection:Connection,worker:UUID,aggregate_id:UUID)->list[dict[str,Any]]:
    rows=connection.execute("""select from_type,from_id,relationship,to_type,to_id,status,provenance,created_at
        from stage2_relationships where worker_id=%s and (from_id=%s or to_id=%s) order by created_at,id""",(worker,aggregate_id,aggregate_id)).fetchall()
    return [{"from_type":r[0],"from_id":str(r[1]),"relationship":r[2],"to_type":r[3],"to_id":str(r[4]),"status":r[5],"provenance":r[6],"created_at":_json(r[7])} for r in rows]


def list_graph_work(connection: Connection, worker: UUID) -> list[dict[str, Any]]:
    """List only assessed work belonging to the authenticated worker."""
    rows = connection.execute(
        """select distinct on (a.aggregate_id) a.aggregate_id,a.snapshot
           from stage2_assessments a
           join work_events w on w.worker_id=a.worker_id and w.id=a.aggregate_id
           where a.worker_id=%s and a.aggregate_type='WORK_EVENT'
           order by a.aggregate_id,a.aggregate_version desc,a.created_at desc""",
        (worker,),
    ).fetchall()
    result = []
    for aggregate_id, snapshot in rows:
        result.append({
            "work_event_id": str(aggregate_id),
            "occupation": snapshot.get("occupation"),
            "work_date": _json(snapshot.get("work_date")),
            "work_value_paise": snapshot.get("work_value_paise"),
            "reported_received_paise": snapshot.get("reported_received_paise"),
            "outstanding_paise": snapshot.get("outstanding_paise"),
            "assessment_status": snapshot.get("assessment_status"),
            "aggregate_version": snapshot.get("aggregate_version"),
        })
    return result


def financial_profile_snapshot(connection: Connection, worker: UUID) -> dict[str, Any]:
    """Worker-only Stage 3/4 bridge, aggregated from latest persisted work assessments."""
    rows = connection.execute(
        """select distinct on (a.aggregate_id) a.aggregate_id,a.snapshot,a.aggregate_version,a.rubric_version,a.created_at
           from stage2_assessments a
           join work_events w on w.worker_id=a.worker_id and w.id=a.aggregate_id
           where a.worker_id=%s and a.aggregate_type='WORK_EVENT'
           order by a.aggregate_id,a.aggregate_version desc,a.created_at desc""",
        (worker,),
    ).fetchall()
    work_value = 0
    work_value_unknown = 0
    received = 0
    pending = 0
    pending_unknown = 0
    limited = 0
    declared = 0
    platform_gross = 0
    platform_deductions = 0
    platform_net = 0
    findings: list[dict[str, Any]] = []
    work_records: list[dict[str, Any]] = []
    for aggregate_id, snapshot, version, rubric_version, assessed_at in rows:
        value = snapshot.get("work_value_paise")
        if value is None:
            work_value_unknown += 1
        else:
            work_value += int(value)
        received += int(snapshot.get("reported_received_paise") or 0)
        balance = snapshot.get("outstanding_paise")
        if balance is None:
            pending_unknown += 1
        else:
            pending += int(balance)
        coverage = snapshot.get("evidence_coverage") or {}
        limited += int(coverage.get("limited_support_paise") or 0)
        declared += int(coverage.get("declared_only_paise") or 0)
        platform = snapshot.get("platform_settlement") or {}
        platform_gross += int(platform.get("gross_earnings_paise") or 0)
        platform_deductions += int(platform.get("deductions_paise") or 0)
        platform_net += int(platform.get("net_settlement_paise") or 0)
        for finding in snapshot.get("findings", []):
            findings.append({"work_event_id": str(aggregate_id), **finding})
        work_records.append({
            "work_event_id": str(aggregate_id),
            "aggregate_version": version,
            "assessment_version": rubric_version,
            "occupation": snapshot.get("occupation"),
            "work_date": _json(snapshot.get("work_date")),
            "work_value_paise": value,
            "platform_settlement": platform or None,
            "reported_received_paise": snapshot.get("reported_received_paise"),
            "outstanding_paise": balance,
            "assessment_status": snapshot.get("assessment_status"),
            "snapshot_id": snapshot.get("snapshot_id"),
            "assessed_at": _json(assessed_at),
        })
    (expenses,) = connection.execute(
        "select coalesce(sum(amount_paise),0) from expense_claims where worker_id=%s", (worker,)
    ).fetchone()
    (unique_claim_total, unique_claim_count) = connection.execute(
        """select coalesce(sum(amount_paise),0),count(*) from payment_claims
           where worker_id=%s and reported_status='REPORTED_RECEIVED'
             and financial_class in ('WORK_INCOME','OTHER_INCOME','REIMBURSEMENT')""",
        (worker,),
    ).fetchone()
    (established_total, established_count, candidate_count) = connection.execute(
        """select coalesce(sum(amount_paise) filter(where status='ESTABLISHED'),0),
                  count(*) filter(where status='ESTABLISHED'),count(*) filter(where status<>'ESTABLISHED')
           from stage2_payment_identities where worker_id=%s""",
        (worker,),
    ).fetchone()
    payment_identities = _all(connection,
        """select i.id,i.status,i.amount_paise,i.matching_basis,
                  array_remove(array_agg(distinct l.payment_claim_id),null) claim_ids,
                  count(distinct o.normalized_observation_id) observation_count
           from stage2_payment_identities i
           left join stage2_payment_claim_links l on l.worker_id=i.worker_id and l.payment_identity_id=i.id
           left join stage2_payment_observation_links o on o.worker_id=i.worker_id and o.payment_identity_id=i.id
           where i.worker_id=%s group by i.id,i.status,i.amount_paise,i.matching_basis,i.created_at
           order by i.created_at,i.id""", (worker,))
    unresolved_claim_ids = [claim_id for identity in payment_identities if identity["status"] != "ESTABLISHED"
                            for claim_id in identity["claim_ids"]]
    unresolved_reported = 0
    if unresolved_claim_ids:
        unresolved_reported = connection.execute(
            """select coalesce(sum(amount_paise),0) from payment_claims
               where worker_id=%s and id=any(%s) and reported_status='REPORTED_RECEIVED'
                 and financial_class in ('WORK_INCOME','OTHER_INCOME','REIMBURSEMENT')""",
            (worker, unresolved_claim_ids)).fetchone()[0]
    source_relationships = connection.execute(
        """select relationship,status,count(*) from stage2_relationships where worker_id=%s
           group by relationship,status order by relationship,status""",
        (worker,),
    ).fetchall()
    household_row = connection.execute(
        """select id,profile_version,consent_status,assessment_period_start,assessment_period_end,attributes
           from household_profiles where worker_id=%s and consent_status <> 'REVOKED'
           order by profile_version desc,declared_at desc limit 1""",
        (worker,),
    ).fetchone()
    household = None
    if household_row:
        policy = (household_row[5] or {}).get("policy_result", {})
        household = {
            "household_id": str(household_row[0]),
            "profile_version": household_row[1],
            "consent_status": household_row[2],
            "assessment_period_start": _json(household_row[3]),
            "assessment_period_end": _json(household_row[4]),
            "annual_income_status": policy.get("annual_household_income_status"),
            "annual_income_paise": policy.get("annual_income_paise"),
            "monthly_income_denominator_paise": policy.get("monthly_income_denominator_paise"),
            "monthly_existing_repayment_paise": policy.get("monthly_existing_repayment_paise"),
            "monthly_proposed_repayment_paise": policy.get("monthly_proposed_repayment_paise"),
            "repayment_policy_result": policy.get("repayment_policy_result"),
            "decision": policy.get("decision"),
            "observed_financial_context": policy.get("observed_financial_context"),
            "source": "WORKER_DECLARED_POLICY_INPUTS",
        }
    return {
        "schema_version": 2,
        "worker_id": str(worker),
        "access_scope": "WORKER_SELF_ONLY",
        "reporting_period": None,
        "generated_at": datetime.now(UTC).isoformat(),
        "work_event_count": len(work_records),
        "work_value_paise": work_value if work_records and work_value_unknown == 0 else None,
        "work_value_known_paise": work_value,
        "work_value_unknown_count": work_value_unknown,
        "reported_received_paise": received,
        "unique_received_claims_paise": int(unique_claim_total),
        "unique_received_claim_count": int(unique_claim_count),
        "established_canonical_receipts_paise": int(established_total),
        "established_canonical_payment_count": int(established_count),
        "unresolved_payment_identity_count": int(candidate_count),
        "unresolved_reported_claims_paise": int(unresolved_reported),
        "payment_identities": [{"id": str(identity["id"]), "status": identity["status"],
            "amount_paise": identity["amount_paise"], "matching_basis": identity["matching_basis"],
            "payment_claim_ids": [str(value) for value in identity["claim_ids"]],
            "observation_count": int(identity["observation_count"])} for identity in payment_identities],
        "source_relationship_summary": [
            {"relationship": relation, "status": status, "count": count}
            for relation, status, count in source_relationships
        ],
        "platform_gross_earnings_paise": platform_gross,
        "platform_deductions_paise": platform_deductions,
        "platform_net_settlement_paise": platform_net,
        "outstanding_paise": pending if pending_unknown == 0 else None,
        "outstanding_known_paise": pending,
        "outstanding_unknown_count": pending_unknown,
        "limited_support_paise": limited,
        "declared_only_paise": declared,
        "expenses_all_time_paise": int(expenses),
        "household_assessment": household,
        "findings": findings,
        "work_records": work_records,
        "limitations": [
            "This is a worker-authorized Stage 2 summary, not a lender decision or certified income.",
            "Reported payments are counted from allocated claims; evidence observations do not add receipts.",
            "Established payment identity means observations describe one reported movement; it does not verify occurrence or issuer authenticity.",
            "Expenses are all-time totals; no reporting period was selected.",
        ],
    }


def graph_for_work(connection: Connection, worker: UUID, work_id: UUID) -> dict[str, Any] | None:
    """Build a review graph from persisted Stage 1 claims and Stage 2 records."""
    row = connection.execute(
        """select a.snapshot,w.income_stream_id,i.occupation_code,i.label,w.counterparty_id,c.display_name
           from stage2_assessments a
           join work_events w on w.worker_id=a.worker_id and w.id=a.aggregate_id
           join income_streams i on i.worker_id=w.worker_id and i.id=w.income_stream_id
           left join counterparties c on c.worker_id=w.worker_id and c.id=w.counterparty_id
           where a.worker_id=%s and a.aggregate_type='WORK_EVENT' and a.aggregate_id=%s
           order by a.aggregate_version desc,a.created_at desc limit 1""",
        (worker, work_id),
    ).fetchone()
    if row is None:
        return None
    snapshot, stream_id, occupation_code, stream_label, work_counterparty_id, work_counterparty_name = row
    nodes: dict[str, dict[str, Any]] = {}
    edges: list[dict[str, Any]] = []

    def add_node(node_id: str, node_type: str, label: str, detail: str | None = None, status: str | None = None) -> None:
        nodes[node_id] = {"id": node_id, "type": node_type, "label": label, "detail": detail, "status": status}

    add_node(str(work_id), "WORK_EVENT", f"{snapshot.get('occupation') or 'Work'} activity",
             f"Work value: {snapshot.get('work_value_paise') if snapshot.get('work_value_paise') is not None else 'unknown'} paise",
             snapshot.get("completion_status"))
    add_node(str(worker), "WORKER", "Worker", "Authenticated owner of this financial history", "OWNER")
    edges.append({"from_id": str(worker), "relationship": "RECORDED", "to_id": str(work_id),
                  "status": "OWNED", "explanation": "This work record belongs to the authenticated worker."})
    occupation_id = f"occupation:{occupation_code}"
    stream_node_id = f"income-stream:{stream_id}"
    add_node(occupation_id, "OCCUPATION", str(occupation_code).replace("_", " "), "Occupation template for this income stream", "CONFIGURED")
    add_node(stream_node_id, "INCOME_STREAM", stream_label, "Worker-configured income stream", "ACTIVE")
    edges.append({"from_id": str(work_id), "relationship": "RECORDED_UNDER", "to_id": stream_node_id,
                  "status": "PERSISTED", "explanation": "The work event belongs to this worker income stream."})
    edges.append({"from_id": stream_node_id, "relationship": "USES_OCCUPATION", "to_id": occupation_id,
                  "status": "CONFIGURED", "explanation": "The income stream uses this occupation template."})
    if work_counterparty_id:
        payer_id = str(work_counterparty_id)
        add_node(payer_id, "COUNTERPARTY", work_counterparty_name or "Payer", "Saved counterparty on the work event", "WORKER_RECORDED")
        edges.append({"from_id": payer_id, "relationship": "ASSOCIATED_WITH", "to_id": str(work_id),
                      "status": "WORKER_REPORTED", "explanation": "The worker associated this payer with the work record."})
    payment_ids = [UUID(str(p["claim_id"])) for p in snapshot.get("payment_claims", [])]
    payment_parties = connection.execute(
        """select p.id,p.counterparty_id,c.display_name from payment_claims p
           left join counterparties c on c.worker_id=p.worker_id and c.id=p.counterparty_id
           where p.worker_id=%s and p.id=any(%s)""",
        (worker, payment_ids),
    ).fetchall() if payment_ids else []
    party_by_payment = {str(p[0]): (str(p[1]) if p[1] else None, p[2]) for p in payment_parties}
    for payment in snapshot.get("payment_claims", []):
        payment_id = str(payment["claim_id"])
        amount = payment.get("claim_amount_paise")
        add_node(payment_id, "PAYMENT_CLAIM", f"Reported payment · {amount if amount is not None else 'unknown'} paise",
                 f"{payment.get('method') or 'method unknown'} · {payment.get('status') or 'status unknown'}",
                 payment.get("status"))
        edges.append({"from_id": str(work_id), "relationship": "ALLOCATED_PAYMENT", "to_id": payment_id,
                      "status": "STAGE1_CLAIM", "explanation": "This worker-reported payment is allocated to the work record."})
        identity_id = payment.get("payment_identity_id")
        if identity_id:
            identity = _one(connection,
                "select status,matching_basis from stage2_payment_identities where worker_id=%s and id=%s",
                (worker, UUID(identity_id)))
            if identity:
                add_node(identity_id, "PAYMENT_IDENTITY", "One reported movement",
                         f"{identity['matching_basis']}; identity match is separate from payment authenticity",
                         identity["status"])
                edges.append({"from_id": payment_id, "relationship": "REPRESENTS", "to_id": identity_id,
                              "status": identity["status"],
                              "explanation": "This claim describes a Stage 2 payment identity; supporting observations are not added as income."})
                observation_links = _all(connection,
                    """select n.id,n.evidence_id,n.source_type,n.source_provider,n.amount_paise,n.source_reference,
                              n.authentication_status,n.limitations,l.relationship,l.decision_state,l.basis
                       from stage2_payment_observation_links l
                       join stage2_normalized_observations n on n.worker_id=l.worker_id and n.id=l.normalized_observation_id
                       where l.worker_id=%s and l.payment_identity_id=%s""",
                    (worker, UUID(identity_id)))
                for observation in observation_links:
                    obs_id = str(observation["id"])
                    add_node(obs_id, "SOURCE_OBSERVATION", f"{observation['source_type']} observation",
                             f"{observation['source_provider']} · {observation['amount_paise']} paise · reference {observation['source_reference'] or 'unknown'}; "
                             f"{observation['authentication_status']}; {', '.join(observation['limitations'])}",
                             "REJECTED_MATCH" if observation["decision_state"] == "REJECTED" else observation["relationship"])
                    edges.append({"from_id": obs_id, "relationship": "REJECTED_MATCH" if observation["decision_state"] == "REJECTED" else observation["relationship"],
                                  "to_id": identity_id, "status": observation["authentication_status"],
                                  "explanation": f"{observation['basis'].get('basis', 'recorded source relationship')}; "
                                  f"worker decision {observation['decision_state']}; "
                                  "user-supplied source is not issuer-verified."})
                    if observation["evidence_id"]:
                        derived = _one(connection,
                            """select id from stage2_evidence_observations
                               where worker_id=%s and evidence_id=%s and claim_id=%s
                               order by created_at desc limit 1""",
                            (worker, observation["evidence_id"], UUID(payment_id)))
                        if derived:
                            edges.append({"from_id": obs_id, "relationship": "DERIVED_FROM",
                                          "to_id": str(derived["id"]), "status": "SAME_SOURCE",
                                          "explanation": "The normalized OCR and document reading derive from the same uploaded file; they are not independent evidence."})
        payer_id, payer_name = party_by_payment.get(payment_id, (None, None))
        if payer_id:
            add_node(payer_id, "COUNTERPARTY", payer_name or "Payer", "Saved payment counterparty", "WORKER_RECORDED")
            edges.append({"from_id": payer_id, "relationship": "REPORTED_PAYER", "to_id": payment_id,
                          "status": "WORKER_REPORTED", "explanation": "Payer identity is a worker-supplied association."})
        source_id = payment.get("source_observation_id")
        if source_id:
            source_id = str(source_id)
            add_node(source_id, "SOURCE_OBSERVATION", "Capture source", "Original Stage 1 source observation", "USER_REPORTED")
            edges.append({"from_id": source_id, "relationship": "ASSERTS", "to_id": payment_id,
                          "status": "DECLARED", "explanation": "The source observation records the worker's original statement."})
        for observation in payment.get("evidence_observations", []):
            evidence_id = str(observation["observation_id"])
            discrepant = bool(observation.get("discrepancies")) or (
                observation.get("amount_paise") is not None and amount is not None and observation["amount_paise"] != amount
            )
            add_node(evidence_id, "EVIDENCE_OBSERVATION", "Document observation",
                     f"OCR amount: {observation.get('amount_paise') if observation.get('amount_paise') is not None else 'unknown'} paise · {observation.get('status') or 'status unknown'}",
                     "CONFLICT" if discrepant else "OBSERVED")
            edges.append({"from_id": evidence_id, "relationship": "CONTRADICTS" if discrepant else "SUPPORTS",
                          "to_id": payment_id, "status": "OCR_OBSERVATION",
                          "explanation": "OCR observations preserve document text; they do not establish issuer authenticity."})

    for finding in snapshot.get("findings", []):
        finding_id = f"finding:{finding.get('reason_code')}"
        add_node(finding_id, "INTEGRITY_FINDING", str(finding.get("reason_code", "Finding")).replace("_", " "),
                 finding.get("explanation"), finding.get("category"))
        edges.append({"from_id": str(work_id), "relationship": "HAS_FINDING", "to_id": finding_id,
                      "status": finding.get("category"), "explanation": finding.get("explanation")})

    for response in snapshot.get("worker_review_responses", []):
        response_id = str(response["response_id"])
        add_node(response_id, "WORKER_RESPONSE", response.get("choice", "Worker response").replace("_", " "),
                 response.get("note"), "RECORDED")
        edges.append({"from_id": response_id, "relationship": "RESPONDS_TO", "to_id": str(response["related_id"]),
                      "status": "WORKER_ASSERTION", "explanation": "The worker response is retained separately from the original claim."})

    for relation in list_relationships(connection, worker, work_id):
        if relation["from_type"] == "SOURCE_OBSERVATION" and relation["to_type"] == "WORK_EVENT":
            source_id = relation["from_id"]
            add_node(source_id, "SOURCE_OBSERVATION", "Work capture source", "Persisted source relationship", relation["status"])
            edges.append({"from_id": source_id, "relationship": relation["relationship"], "to_id": relation["to_id"],
                          "status": relation["status"], "explanation": "Persisted relationship from the Stage 2 consumer."})
        elif relation["from_type"] == "COUNTERPARTY_RESPONSE":
            response_id = relation["from_id"]
            add_node(response_id, "CUSTOMER_ASSERTION", "Customer response",
                     "Scoped link response; this is a separate customer assertion, not independent proof of payment.",
                     relation["status"])
            edges.append({"from_id": response_id, "relationship": relation["relationship"],
                          "to_id": str(work_id), "status": relation["status"],
                          "explanation": "A customer responded through a scoped link; response authentication is limited."})

    if payment_ids:
        payment_responses = _all(connection,
            """select r.id,r.response,q.target_id,l.payment_identity_id
                 from confirmation_responses r join confirmation_requests q
                   on q.worker_id=r.worker_id and q.id=r.request_id
                 left join stage2_payment_claim_links l
                   on l.worker_id=q.worker_id and l.payment_claim_id=q.target_id
                where q.worker_id=%s and q.target_type='PAYMENT_CLAIM' and q.target_id=any(%s)""",
            (worker,payment_ids))
        for reply in payment_responses:
            response_id = str(reply["id"])
            payment_id = str(reply["target_id"])
            contradicted = reply["response"] in {"DISPUTED","NOT_PAID","NOT_COMPLETED"}
            add_node(response_id,"CUSTOMER_ASSERTION",f"Customer {reply['response'].lower().replace('_',' ')}",
                     "Anonymous scoped payment link; this assertion is separate from the worker claim and is not issuer proof.",
                     "DISPUTED" if contradicted else "LIMITED_ASSERTION")
            edges.append({"from_id":response_id,"relationship":"CONTRADICTS" if contradicted else "ASSERTS",
                          "to_id":payment_id,"status":"LIMITED_ASSERTION",
                          "explanation":"Customer response is scoped to this payment claim, with limited anonymous-link authentication."})
            if reply["payment_identity_id"]:
                edges.append({"from_id":response_id,"relationship":"POSSIBLY_SAME_AS",
                              "to_id":str(reply["payment_identity_id"]),"status":"LIMITED_ASSERTION",
                              "explanation":"This reply describes the scoped reported movement; it does not independently establish payment occurrence."})

    # A short, worker-scoped activity history from the records already persisted for
    # this work. These are capture/assessment times, never invented work dates.
    activity = connection.execute(
        """select happened_at, kind, record_id, detail from (
             select w.created_at as happened_at, 'WORK_CAPTURED' as kind, w.id as record_id,
                    'Worker saved the work claim' as detail
               from work_events w where w.worker_id=%s and w.id=%s
             union all
             select p.created_at, 'PAYMENT_REPORTED', p.id,
                    'Worker reported ' || (p.amount_paise::numeric / 100)::text || ' INR via ' || p.payment_method
               from payment_claims p join allocation_claims a
                 on a.worker_id=p.worker_id and a.payment_claim_id=p.id
              where a.worker_id=%s and a.work_event_id=%s
             union all
             select l.created_at, 'EVIDENCE_ATTACHED', l.id, 'Supporting file attached to this work or payment'
               from evidence_links l where l.worker_id=%s and
                ((l.target_type='WORK_EVENT' and l.target_id=%s) or
                 (l.target_type='PAYMENT_CLAIM' and l.target_id in
                    (select a.payment_claim_id from allocation_claims a where a.worker_id=%s and a.work_event_id=%s)))
             union all
             select r.answered_at, 'CUSTOMER_RESPONDED', r.id, 'Customer response: ' || r.response
               from confirmation_responses r join confirmation_requests q
                 on q.worker_id=r.worker_id and q.id=r.request_id
              where q.worker_id=%s and
                ((q.target_type='WORK_EVENT' and q.target_id=%s) or
                 (q.target_type='PAYMENT_CLAIM' and q.target_id in
                   (select a.payment_claim_id from allocation_claims a where a.worker_id=%s and a.work_event_id=%s)))
             union all
             select f.created_at, 'FINDING_CREATED', f.id, f.reason_code
               from stage2_integrity_findings f
              where f.worker_id=%s and f.aggregate_type='WORK_EVENT' and f.aggregate_id=%s
             union all
             select cr.created_at, 'CLAIM_CORRECTED', cr.id, coalesce(cr.reason,'Claim revision saved')
               from claim_revisions cr where cr.worker_id=%s and cr.target_type='WORK_EVENT' and cr.target_id=%s
             union all
             select a.created_at, 'REASSESSED', a.id, 'Stage 2 assessment version ' || a.aggregate_version::text
               from stage2_assessments a
              where a.worker_id=%s and a.aggregate_type='WORK_EVENT' and a.aggregate_id=%s
           ) events order by happened_at desc, kind, record_id limit 60""",
        (worker,work_id,worker,work_id,worker,work_id,worker,work_id,
         worker,work_id,worker,work_id,worker,work_id,worker,work_id,worker,work_id),
    ).fetchall()

    return {
        "schema_version": 1,
        "work_event_id": str(work_id),
        "aggregate_version": snapshot.get("aggregate_version"),
        "assessment_status": snapshot.get("assessment_status"),
        "nodes": list(nodes.values()),
        "edges": edges,
        "activity": [{"at": row[0].isoformat(), "kind": row[1], "record_id": str(row[2]), "detail": row[3]}
                     for row in activity],
        "limitations": snapshot.get("limitations", []),
    }


def graph_for_worker(connection: Connection, worker: UUID) -> dict[str, Any]:
    """Combine owned assessed work graphs into one worker-scoped investigation view."""
    nodes: dict[str, dict[str, Any]] = {}
    edges: dict[tuple[str, str, str], dict[str, Any]] = {}
    version = 0
    for work in list_graph_work(connection, worker):
        graph = graph_for_work(connection, worker, UUID(work["work_event_id"]))
        if graph is None:
            continue
        version = max(version, int(graph["aggregate_version"] or 0))
        for node in graph["nodes"]:
            nodes[node["id"]] = node
        for edge in graph["edges"]:
            edges[(edge["from_id"], edge["relationship"], edge["to_id"])] = edge
    # Repeated worker-entered names are useful review context, but never an
    # automatic counterparty identity merge or proof of independent attestations.
    names: dict[str, str] = {}
    for node in nodes.values():
        if node["type"] != "COUNTERPARTY":
            continue
        normalized = " ".join(node["label"].casefold().split())
        if normalized in names and names[normalized] != node["id"]:
            edge = {"from_id": names[normalized], "relationship": "POSSIBLY_SAME_AS",
                    "to_id": node["id"], "status": "IDENTITY_UNRESOLVED",
                    "explanation": "These worker-entered payer names match. Their identities and the independence of any responses have not been established."}
            edges[(edge["from_id"], edge["relationship"], edge["to_id"])] = edge
        else:
            names[normalized] = node["id"]
    return {"schema_version": 1, "work_event_id": str(worker), "aggregate_version": version,
            "assessment_status": "WORKER_SCOPE", "nodes": list(nodes.values()), "edges": list(edges.values()),
            "limitations": ["Only this worker's assessed Stage 1/2 records are displayed; source matches are not issuer verification."]}


def graph_for_household(connection: Connection, worker: UUID) -> dict[str, Any] | None:
    household = _one(connection,
        """select id,profile_version,attributes from household_profiles
           where worker_id=%s and consent_status<>'REVOKED'
           order by profile_version desc,declared_at desc limit 1""", (worker,))
    if household is None:
        return None
    household_id = household["id"]
    nodes: list[dict[str, Any]] = [{"id": str(household_id), "type": "HOUSEHOLD", "label": "Household",
        "detail": "Scoped household declaration and informational assessment", "status": "DECLARED"}]
    edges: list[dict[str, Any]] = []
    members = _all(connection,
        """select id,relationship,earning_status,consent_status from household_members
           where worker_id=%s and household_id=%s order by id""", (worker, household_id))
    for member in members:
        member_id = str(member["id"])
        nodes.append({"id": member_id, "type": "HOUSEHOLD_MEMBER", "label": member["relationship"].replace("_", " "),
                      "detail": f"{member['earning_status']}; {member['consent_status']}", "status": member["consent_status"]})
        edges.append({"from_id": member_id, "relationship": "MEMBER_OF", "to_id": str(household_id),
                      "status": "DECLARED", "explanation": "The household relationship was declared for this assessment."})
        incomes = _all(connection,
            """select id,category,occupation,active_months,historical_monthly_amount_paise,known_status,
                      internal_transfer_group,source_claim_ids from household_income_declarations
               where worker_id=%s and household_id=%s and member_id=%s order by id""",
            (worker, household_id, member["id"]))
        for income in incomes:
            income_id = str(income["id"])
            internal = income["category"] == "INTERNAL_TRANSFER"
            nodes.append({"id": income_id, "type": "INCOME_DECLARATION", "label": income["occupation"] or income["category"],
                          "detail": f"{income['active_months'] if income['active_months'] is not None else 'unknown'} months · "
                                    f"{income['historical_monthly_amount_paise'] if income['historical_monthly_amount_paise'] is not None else 'unknown'} paise/month",
                          "status": "EXCLUDED_INTERNAL_TRANSFER" if internal else income["known_status"]})
            edges.append({"from_id": member_id, "relationship": "DECLARES", "to_id": income_id,
                          "status": "WORKER_DECLARED", "explanation": "Historical income estimate; it is not a generated payment transaction."})
            if internal:
                edges.append({"from_id": income_id, "relationship": "EXCLUDED_FROM_HOUSEHOLD_EARNINGS",
                              "to_id": str(household_id), "status": "POLICY_EXCLUSION",
                              "explanation": "An internal remittance is not additional household earnings."})
            for raw_claim_id in income["source_claim_ids"] or []:
                claim = _one(connection,
                    "select amount_paise from payment_claims where worker_id=%s and id=%s",
                    (worker, UUID(str(raw_claim_id))))
                if claim is None:
                    continue
                nodes.append({"id": str(raw_claim_id), "type": "PAYMENT_CLAIM", "label": "Linked receipt",
                              "detail": f"{claim['amount_paise']} paise; reported worker claim", "status": "REPORTED"})
                edges.append({"from_id": str(raw_claim_id), "relationship": "OBSERVED_WITHIN",
                              "to_id": income_id, "status": "CONTEXT_ONLY",
                              "explanation": "Linked receipt overlaps the historical declaration and is not added to it."})
    policy = (household["attributes"] or {}).get("policy_result", {})
    nodes.append({"id": f"policy:{household_id}", "type": "HOUSEHOLD_ASSESSMENT", "label": "Policy screen",
                  "detail": f"Annual declared income {policy.get('annual_income_paise') if policy.get('annual_income_paise') is not None else 'unknown'} paise; "
                            f"repayment ratio {policy.get('repayment_ratio') or 'unknown'}",
                  "status": "INFORMATIONAL_ONLY"})
    edges.append({"from_id": str(household_id), "relationship": "HAS_ASSESSMENT",
                  "to_id": f"policy:{household_id}", "status": "INFORMATIONAL_ONLY",
                  "explanation": "This is a deterministic policy screen, not loan approval or income certification."})
    return {"schema_version": 1, "work_event_id": str(household_id), "aggregate_version": household["profile_version"],
            "assessment_status": "HOUSEHOLD_DECLARATION", "nodes": nodes, "edges": edges,
            "limitations": ["Only scoped household declarations and this worker's linked financial claims are shown.",
                            "Unknown months and debts remain unknown; short observed periods are not annualized."]}


def process_worker_once(pool:ConnectionPool,files_root:Path)->bool:
    with pool.connection() as connection:
        connection.autocommit=True
        result=process_one(connection,files_root)
        connection.autocommit=False
        return result
