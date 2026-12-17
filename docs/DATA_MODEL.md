# Stage 1 data model

PostgreSQL is authoritative. SQLite keeps local capture requests and retry state. Additive SQL migrations preserve the earlier transaction/revision schema; legacy projections are created only when an actual payment date is provided.

```mermaid
erDiagram
  WORKERS ||--o{ INCOME_STREAMS : owns
  INCOME_STREAMS ||--o{ WORKER_SERVICES : offers
  WORKERS ||--o{ COUNTERPARTIES : knows
  INCOME_STREAMS ||--o{ WORK_EVENTS : groups
  COUNTERPARTIES o|--o{ WORK_EVENTS : payer
  WORK_EVENTS ||--|{ WORK_LINE_ITEMS : describes
  WORK_EVENTS ||--o{ ALLOCATION_CLAIMS : settled_by
  PAYMENT_CLAIMS ||--o{ ALLOCATION_CLAIMS : allocates
  CAPTURE_SESSIONS ||--o{ SOURCE_OBSERVATIONS : observes
  CAPTURE_SESSIONS ||--o{ WORK_EVENTS : creates
  CAPTURE_SESSIONS ||--o{ PAYMENT_CLAIMS : reports
  CAPTURE_SESSIONS ||--o{ EXPENSE_CLAIMS : records
  CAPTURE_SESSIONS ||--o{ MONEY_MOVEMENTS : records
  EVIDENCE_ITEMS ||--o{ EVIDENCE_LINKS : attached_as
  WORKERS ||--o{ CONFIRMATION_REQUESTS : asks
  CONFIRMATION_REQUESTS ||--o| CONFIRMATION_RESPONSES : receives
  WORKERS ||--o{ STAGE2_OUTBOX_EVENTS : hands_off
```

Actual Stage 1 SQL identifiers are in `migrations/0006_stage1_financial_claims.sql`; names above use its lowercase/plural table names. Stage 2 normalized observations, claim-scoped payment identities, relationship edges, findings, actions, assessment snapshots, cash-origin proposals and household declarations are additive migrations `0012`–`0018`. See [Stage 2 TrustGraph](STAGE_2_TRUSTGRAPH.md) for the complete Stage 2 model and caveats.

## Financial rules

- `work_events` and `work_line_items` hold the obligation; `payment_claims` hold a reported movement; `allocation_claims` connect them.
- One work event can have multiple payments. One payment can be split among multiple work events through multiple allocations.
- Advances retain their kind; they are not automatically completed work income.
- Unknown line amounts stay `NULL`; they do not become zero.
- Paise are integer bigint values with INR currency constraints.
- An allocation cannot exceed the payment amount. Overpayment against a known work total is rejected for clarification.
- Expenses and money movements are separate tables. Cash deposit, personal transfer, loan and collected-for-other are not automatically work receipts.
- Stage 1 trust status remains pending assessment. Source text is a source observation, not independent corroboration.
- Technical idempotency uses `client_request_id` and a request hash. It does not prove two descriptions are different real-world payments.
- Corrections should be appended as revisions; existing rows are not silently rewritten.

## Source and downstream identity

`capture_sessions.id`, `source_observations.id`, `work_events.id`, `payment_claims.id`, and `allocation_claims.id` have separate meanings. An external reference is retained where supplied. The future canonical payment identity belongs to Stage 2 reconciliation and is not created by UUID generation in Stage 1.

## Migration sequence

`0006` adds financial claims and Stage 2 outbox; `0007` safely cascades worker-owned Stage 1 children on explicit account erasure; `0008` handles `due_date` for databases that ran an earlier `0006`; `0009` makes evidence linking idempotent; `0010` adds the explicit synthetic-demo worker marker; `0011` adds import idempotency and row metadata; `0012`–`0018` add Stage 2/RBI storage, settlement components, dairy unit rates and RLS. Production migration commands are additive and must run before application rollout.
