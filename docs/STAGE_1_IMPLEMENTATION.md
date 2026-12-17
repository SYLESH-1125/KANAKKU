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

- Expo Audio recording and upload are implemented. Faster Whisper Small was loaded from the offline cache and transcribed one 11.5s synthetic English India voice clip. PyAV is pinned below 19 because faster-whisper 1.2.1 is incompatible with PyAV 19. The ASR got the money facts right but misheard “blouse” as “Blau's”; physical-device, human, Tamil and mixed-language audio remain unverified.
- Gemma E4B is the primary local structured extractor, with Qwen 3.5 4B as provider-failure fallback. The user-supplied 12-example benchmark is preliminary; one local Gemma synthetic extraction smoke test also ran. The 100-case rules evaluation is a separate synthetic rules-only benchmark.
- The mobile work form now represents any number of separate payment rows/methods. Voice candidates preserve provenance and require explicit review; editing a value invalidates that acknowledgement.
- Safety corpus follow-up: deterministic handling now separates total/gross/deduction/balance roles, refuses unsupported generic income attribution, and discards instruction-like prefixes when the source statement is clearly delimited. The 100-case rules run reports 0 excess receipts vs labels; extraction is not perfect and is not a production guarantee.
- Customer acknowledgment QR is now rendered in the mobile capture/receivables flow, with a selectable HTTPS/LAN URL and share action. The public API journey is database-tested; scan from a second physical device remains unverified.
- Latest verification: **225 backend tests**, Ruff, **28 mobile suites/247 Jest tests**, TypeScript and focused ESLint pass. The full suite now runs with disposable PostgreSQL in this environment.
- The project is not yet an integrated Stage 1–4 product: Stage 2 has the transactional event boundary but no full reconciliation engine; legacy insights, readiness, passport and schemes screens have not been migrated to canonical reconciled Stage 1 claims.

## Still required for the finale MVP

- Run a real worker recording, Faster Whisper transcription and Gemma/rules interpretation on a physical phone. The current ASR smoke used synthetic Windows speech and does not measure field quality.
- Scan the acknowledgment QR from a second physical device; verify scope, expiry and response there.
- OCR review and matching to an existing payment claim.
- Mobile CSV import review/classification UI; the backend import persists unclassified source observations.
- One actionable Income Inbox covering drafts, sync issues, imports, evidence and customer responses.
- Full DB-backed regression suite and physical-device end-to-end run.
- Stage 2 reconciliation consumer and Stage 3/4 integration with canonical reconciled claims; existing downstream screens remain legacy-backed.

Three synthetic profiles are seeded in the private development database by `backend/scripts/seed_stage1_demo.py`. The script requires `KANAKKU_DEMO_MODE=true`, marks accounts with `workers.demo_synthetic`, and its reset path deletes only those marked accounts. The mobile UI reads the server marker and displays a fictional-data notice. The flow does not bypass authentication.

## Verification as of 2026-12-17

- Full PostgreSQL-backed backend `pytest -q`: **225 passed**; Ruff passed.
- Mobile `npm run typecheck`: passed; `npm test -- --runInBand`: **28 suites, 247 tests passed**; focused ESLint passed.
- API lifecycle regression: ₹1,500 work, ₹500 cash + ₹400 UPI, ₹600 outstanding, idempotent retry, later settlement, public acknowledgment and Stage 2 outbox assertions passed.
- Local Faster Whisper Small CPU INT8 synthetic English TTS test passed after PyAV compatibility pin. No WER/CER or Tamil/mixed audio quality claim is made.
- One local Gemma structured inference smoke passed; model abstained and the deterministic result remained authoritative.
- 100-case rules evaluation: **75% intent, 89% exact receipt totals, 0 false-received rows**; held-out 20: 95% intent, 100% exact receipt, 0 false-received rows.
- External Meta WhatsApp remains disabled because account credentials/public webhook are not configured. Live provider access, mobile QR scan and complete physical-device E2E remain unverified.
