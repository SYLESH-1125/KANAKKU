# Stage 1 implementation status

## Working vertical slice

Stage 1 now has an additive PostgreSQL financial claim model and an Expo manual capture screen. The screen selects or creates an income stream, loads occupation services, captures work value and split payments, previews reported received and outstanding amounts, saves a local retryable capture, and commits through FastAPI. PostgreSQL is the server authority; SQLite keeps the mobile capture request for retry.

The server writes work events, work line items, payment claims, allocation claims, source observations and `financial.claim.committed` outbox events in one transaction. Technical retries with the same client request ID are idempotent. A later payment endpoint attaches a new payment claim to the original work event. Receivables are calculated from line obligations and allocations; unknown obligations remain unknown.

The rules pipeline is deterministic first. It handles amount roles, split payments, basic Tamil/English number phrases and payment aliases, negation/pay-later cues, uncertain dates, and service aliases/fuzzy candidates. Ollama and Groq are bounded optional adapters that return validated candidates; they have no DB access and cannot commit claims. Field interpretation confidence is not treated as evidence trust.

Expense and non-income movement capture use separate write contracts and tables. A cash deposit, own-account transfer, personal transfer, loan, refund, or collection for another party cannot silently increase work receipts. These records also retain source observations and create a Stage 2 handoff event.

Evidence can be attached to an existing Stage 1 target without creating another receipt. The customer link is opaque, hashed at rest, expires after three days, is single use, displays a scoped claim, stores a separate response, and atomically queues a `counterparty.responded` outbox event. URL access logs hide the full nested customer token path.

## Stage 2 boundary

The transactional outbox persists `financial.claim.committed`, `evidence.attached`, and `counterparty.responded` events. Current claim status is `AWAITING_ASSESSMENT`. No Stage 2 trust engine or fabricated verification result is included.

## Current implementation update

- Voice UI and audio upload client are in source, and the server ASR integration is lazy and offline-capable. The user reports the Faster Whisper Small cache is installed. The actual ASR model and a physical phone were not exercised in this pass.
- Gemma E4B is the primary local structured extractor, with Qwen 3.5 4B as provider-failure fallback. A 12-example user benchmark and a separate 100-case synthetic evaluation harness are documented. Only deterministic rules mode ran in this pass.
- The mobile work form now represents any number of separate payment rows/methods. Voice candidates preserve provenance and require explicit review; editing a value invalidates that acknowledgement.
- Safety corpus follow-up: deterministic handling now separates total/gross/deduction/balance roles, refuses unsupported generic income attribution, and discards instruction-like prefixes when the source statement is clearly delimited. The 100-case rules run reports 0 excess receipts vs labels; extraction is not perfect and is not a production guarantee.
- Latest verification: 113 backend unit tests, Ruff, 27 mobile suites/244 Jest tests, TypeScript, and focused ESLint pass. Full DB suite: 119 passed, 2 failed, 98 errors, with database setup blocked by sandbox `pg_ctl` restricted-token error.
- The project is not yet an integrated Stage 1–4 product: Stage 2 has the transactional event boundary but no full reconciliation engine; legacy insights, readiness, passport and schemes screens have not been migrated to canonical reconciled Stage 1 claims.

## Still required for the finale MVP

- Run real recording, Faster Whisper transcription, and Gemma interpretation on a physical device/host. User-provided model benchmarks are not a substitute for this integration test.
- QR rendering and public customer acknowledgment on a separate device.
- OCR review and matching to an existing payment claim.
- Mobile CSV import review/classification UI; the backend import persists unclassified source observations.
- One actionable Income Inbox covering drafts, sync issues, imports, evidence and customer responses.
- Full DB-backed regression suite and physical-device end-to-end run.
- Stage 2 reconciliation consumer and Stage 3/4 integration with canonical reconciled claims; existing downstream screens remain legacy-backed.

Three synthetic profiles are seeded in the private development database by `backend/scripts/seed_stage1_demo.py`. The script requires `KANAKKU_DEMO_MODE=true`, marks accounts with `workers.demo_synthetic`, and its reset path deletes only those marked accounts. The mobile UI reads the server marker and displays a fictional-data notice. The flow does not bypass authentication.

## Verification as of 2026-12-17

- From `backend`, Ruff on `app tests scripts`: passed.
- From `backend`, `..\.tools\python313\python.exe -m pytest tests\unit -q`: **113 passed**.
- Mobile `npm run typecheck`: passed.
- Mobile targeted ESLint for the Stage 1 screen/API: passed.
- Mobile `npm test -- --runInBand`: 27 suites and 244 tests passed.
- Live local synthetic API journey: split payment, idempotent capture, later settlement, evidence attach, customer page, one-use response and outbox status exercised; synthetic accounts deleted afterward.
- Full backend suite: **119 passed, 2 failed, 98 errors**. `pg_ctl` cannot start in this Windows sandbox (`could not create restricted token: error code 87`); database-backed tests remain unverified.
- CSV upload API was live-tested with two synthetic rows: durable review status, idempotent replay and 409 on changed-file replay were verified; temporary account was erased.
- User reports the voice and local model dependencies/caches are available. This verification pass did not load Whisper, invoke Ollama, or test recording on a device.
