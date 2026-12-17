# Stage 1 low-level design

## P0 module map

| Module | Current implementation | Responsibility and checks |
|---|---|---|
| Mobile capture | `mobile/src/screens/stage1/index.tsx` | Stream/service selection, form preview, explicit dates, split payment rows, SQLite retry queue, evidence attach and confirmation sharing. |
| Other financial capture | `mobile/src/screens/stage1-other/index.tsx` | Expense vs movement form; same request ID retained for retry. |
| Mobile API | `mobile/src/api/stage1.ts` | Typed paths and camelCase payloads. |
| Mobile local retry | `mobile/src/db/stage1-capture.ts` and schema migration | Pending/synced/failed work capture payloads; SQLite is not the server financial authority. |
| Routes | `backend/app/api/stage1.py` | Authenticate private actions, validate inputs, call domain service; no balance math in route. |
| Work/payment service | `backend/app/services/stage1.py` | Ownership, idempotency hash, transactional writes, allocations, balance computation, outbox. |
| Parser | `backend/app/services/stage1_rules.py` | Candidate intents/fields and ambiguity only; no DB write. |
| Model adapter | `backend/app/services/ai_interpretation.py` | Bounded Ollama/Groq structured output; validates/falls back; no DB authority. |
| Service matching | `backend/app/services/service_matching.py` | Exact aliases then optional fuzzy candidate, no silent identity merge. |
| Evidence | `stage1.attach_evidence`, `app/services/files.py` | Content signature/size, private storage, target ownership, link idempotency, outbox. |
| Customer response | `backend/app/services/stage1_confirmations.py` | Hash token, scoped view, expiry/use check, version-aware response, atomic outbox. |
| Demo fixtures | `backend/scripts/seed_stage1_demo.py` | Requires local demo flag; reset only explicit demo marker; uses normal OTP login. |

## Manual work capture sequence

```mermaid
sequenceDiagram
  actor W as Worker
  participant UI as Expo Stage1Capture
  participant Q as Expo SQLite queue
  participant API as FastAPI /captures/work
  participant D as stage1.create_work_capture
  participant PG as PostgreSQL
  W->>UI: Enter work value 1500, cash 500, UPI 400
  UI->>UI: Preview 900 received / 600 outstanding
  UI->>Q: Save payload and stable clientRequestId
  UI->>API: Authenticated POST
  API->>D: Pydantic-validated WorkCaptureCreate
  D->>PG: Transaction: capture + source + work + 2 payments + allocations + outbox
  PG-->>D: Commit
  D-->>API: IDs and deterministic settlement
  API-->>UI: AWAITING_ASSESSMENT result
  UI->>Q: Mark synced
```

## Later settlement

`POST /work-events/{id}/payments` validates a reported received WORK_INCOME payment, checks owner and existing work/line, serializes by worker lock, rejects known overpayment, creates capture/source/payment/allocation and `payment.allocation.proposed` outbox atomically. Repeating an identical request with the same `clientRequestId` returns the prior record. The mobile Stage 1 screen reloads receivables after commit.

## Customer acknowledgment

Worker-authenticated create route verifies the work belongs to the worker, expires older active links, generates an opaque random token, stores only its SHA-256 hash and returns a path once. The public GET discloses only that work description and stated amounts. POST rechecks one-use and expiry inside the same transaction that writes the separate response and `counterparty.responded` outbox row. The worker status route requires ownership. Access logs redact the entire `/c/...` path.

## Failure and retry behavior

- Manual work capture: SQLite stores the exact payload/request ID; retry is safe.
- Expense/movement capture: the mobile screen retains the pending request body after failure and retries with the same request ID; these two small capture types are not yet persisted in SQLite for process restart.
- Evidence: repeated same file/claim/version/assertion returns the same evidence link.
- Customer: unanswered claim remains saved; expired/replayed token is rejected; worker claim is unchanged.
- AI: provider timeout/schema failure returns deterministic candidate/original text for manual work.
- Database write: service transaction rolls back all related writes or commits together.

## Test coverage status

Financial settlement/rules/matching/provider settings have unit tests; mobile regression suite and typecheck pass. Selected synthetic live HTTP journeys cover work, retry, later settlement, evidence, acknowledgment, expenses/movements and demo login. API integration suite cannot run under this sandbox because bundled PostgreSQL process creation is denied. Audio/device flows and OCR-to-existing-payment matching remain untested.
