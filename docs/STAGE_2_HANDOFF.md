# Stage 1 → Stage 2 handoff

Stage 1 captures worker financial claims. The database-backed Stage 2 consumer now processes claim, evidence, customer response, CSV import, cash-origin and reconciliation-update events. Its deterministic assessments preserve declared-only and limited support states; no issuer-authenticated canonical payment matching or fraud engine is present.

See [Stage 2 TrustGraph](STAGE_2_TRUSTGRAPH.md) for actual event semantics, migrations, observation model, APIs, P/A/E limitations, RBI household capture, operation and verification boundaries.

The worker uses the transactional `stage2_outbox_events` table and PostgreSQL locking, idempotent relationships/snapshots and retry status. Set `KANAKKU_ENABLE_STAGE2_WORKER=false` to stop background consumption; direct database-backed tests call the same consumer function. Stage 3/4 consumers should subscribe to `financial.reconciliation.updated` and use the versioned snapshot contract rather than reinterpret voice/OCR input or add observation rows as income.
