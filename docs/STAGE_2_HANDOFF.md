# Stage 1 → Stage 2 handoff

Stage 1 does not assess whether an income claim is trustworthy. It records a worker claim and durable context, then awaits a Stage 2 consumer.

## Current events

`stage2_outbox_events` is written in the same PostgreSQL transaction as its source claim or response. Implemented event types include:

- `financial.claim.committed`
- `evidence.attached`
- `counterparty.responded`
- `payment.allocation.proposed`

The schema allows `financial.claim.corrected` and `source.observation.imported` for planned extensions. There is no production consumer/verification engine yet; pending rows stay available for retry.

## Payload principles

Payloads include event/schema identity, worker and aggregate identifiers, target claim identifiers, version, amount/allocation context, source observation IDs, evidence IDs where relevant and unresolved fields. They omit unnecessary raw audio/image content. A customer response carries its response ID, response category and claim version, not unrelated customer history.

## Delivery requirements for the consumer

1. Read pending outbox rows with a lease/lock and bounded batch size.
2. Validate `schema_version`, event type and aggregate identity.
3. Use `event_id` as the consumer idempotency key.
4. Reassess when a correction, new source or customer response arrives.
5. Mark delivered only after durable consumer acceptance; retry transient failures with backoff.
6. Never turn a worker statement, OCR result or customer acknowledgment alone into automatic verified income.

## Current status

Atomic outbox inserts were exercised with synthetic local API requests. A separate Stage 2 consumer, delivery worker, retry dashboard and verification result are not implemented. UI labels stay `AWAITING_ASSESSMENT`.
