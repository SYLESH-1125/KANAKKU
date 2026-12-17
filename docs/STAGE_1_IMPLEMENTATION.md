# Stage 1 implementation status

## Working vertical slice

Stage 1 now has an additive PostgreSQL financial claim model and an Expo manual capture screen. The screen selects or creates an income stream, loads occupation services, captures work value and split payments, previews reported received and outstanding amounts, saves a local retryable capture, and commits through FastAPI. PostgreSQL is the server authority; SQLite keeps the mobile capture request for retry.

The server writes work events, work line items, payment claims, allocation claims, source observations and `financial.claim.committed` outbox events in one transaction. Technical retries with the same client request ID are idempotent. A later payment endpoint attaches a new payment claim to the original work event. Receivables are calculated from line obligations and allocations; unknown obligations remain unknown.

The rules pipeline is deterministic first. It handles amount roles, split payments, basic Tamil/English number phrases and payment aliases, negation/pay-later cues, uncertain dates, and service aliases/fuzzy candidates. Ollama and Groq are bounded optional adapters that return validated candidates; they have no DB access and cannot commit claims. Field interpretation confidence is not treated as evidence trust.

Expense and non-income movement capture use separate write contracts and tables. A cash deposit, own-account transfer, personal transfer, loan, refund, or collection for another party cannot silently increase work receipts. These records also retain source observations and create a Stage 2 handoff event.

Evidence can be attached to an existing Stage 1 target without creating another receipt. The customer link is opaque, hashed at rest, expires after three days, is single use, displays a scoped claim, stores a separate response, and atomically queues a `counterparty.responded` outbox event. URL access logs hide the full nested customer token path.

## Stage 2 boundary

The transactional outbox persists `financial.claim.committed`, `evidence.attached`, and `counterparty.responded` events. Current claim status is `AWAITING_ASSESSMENT`. No Stage 2 trust engine or fabricated verification result is included.

## Still required for the finale MVP

- Expo audio capture UI plus installed `expo-audio`.
- Installed Faster Whisper dependency and selected downloaded model; benchmark Tamil, English and mixed utterances before calling local ASR ready.
- Ollama and Qwen download/latency test.
- QR display for the acknowledgment link.
- OCR review and matching to an existing payment claim.
- Mobile CSV import and worker review/classification UI. The authenticated backend endpoint now persists imported rows as unclassified source observations, with idempotency and Stage 2 events.
- A tap-based demo profile selector; current access uses the normal OTP flow with three seeded synthetic phone numbers.
- Full action inbox including sync errors and customer replies.
- Full DB-backed regression suite and physical-device end-to-end run.

Three synthetic profiles are seeded in the private development database by `backend/scripts/seed_stage1_demo.py`. The script requires `KANAKKU_DEMO_MODE=true`, marks accounts with `workers.demo_synthetic`, and its reset path deletes only those marked accounts. The mobile UI reads the server marker and displays a fictional-data notice. The flow does not bypass authentication.

## Verification as of 2026-12-17

- From `backend`, `..\.tools\python313\python.exe -m ruff check app tests`: passed (Python is in the workspace-root `.tools` directory).
- From `backend`, `..\.tools\python313\python.exe -m pytest tests/unit -q`: 90 passed after adding CSV parsing validation.
- Mobile `npm run typecheck`: passed.
- Mobile targeted ESLint for the Stage 1 screen/API: passed.
- Mobile `npm test -- --runInBand`: 27 suites and 244 tests passed.
- Live local synthetic API journey: split payment, idempotent capture, later settlement, evidence attach, customer page, one-use response and outbox status exercised; synthetic accounts deleted afterward.
- Full backend integration suite is not verified because this sandbox cannot launch the bundled PostgreSQL process.
- CSV upload API was live-tested with two synthetic rows: durable review status, idempotent replay and 409 on changed-file replay were verified; temporary account was erased.
- Device microphone/audio and on-device AI have not been run; dependencies are blocked from downloading in the current environment.
