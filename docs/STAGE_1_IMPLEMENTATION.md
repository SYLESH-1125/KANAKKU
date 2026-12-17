# Stage 1 implementation status

## Working vertical slice

Stage 1 now has an additive PostgreSQL financial claim model and an Expo manual capture screen. The screen selects or creates an income stream, loads occupation services, captures work value and split payments, previews reported received and outstanding amounts, saves a local retryable capture, and commits through FastAPI. PostgreSQL is the server authority; SQLite keeps the mobile capture request for retry.

The server writes work events, work line items, payment claims, allocation claims, source observations and `financial.claim.committed` outbox events in one transaction. Technical retries with the same client request ID are idempotent. A later payment endpoint attaches a new payment claim to the original work event. Receivables are calculated from line obligations and allocations; unknown obligations remain unknown.

The rules pipeline is deterministic first. It handles amount roles, split payments, basic Tamil/English number phrases and payment aliases, negation/pay-later cues, uncertain dates, and service aliases/fuzzy candidates. Ollama and Groq are bounded optional adapters that return validated candidates; they have no DB access and cannot commit claims. Field interpretation confidence is not treated as evidence trust.

Expense and non-income movement capture use separate write contracts and tables. A cash deposit, own-account transfer, personal transfer, loan, refund, or collection for another party cannot silently increase work receipts. These records also retain source observations and create a Stage 2 handoff event.

Evidence can be attached to an existing Stage 1 target without creating another receipt. The customer link is opaque, hashed at rest, expires after three days, is single use, displays a scoped claim, stores a separate response, and atomically queues a `counterparty.responded` outbox event. URL access logs hide the full nested customer token path.

## Stage 2 boundary

The transactional outbox persists Stage 1 claims, evidence, customer responses, imports, and worker corrections. The existing Stage 2 consumer normalizes observations, relates them to claims, creates explainable findings/actions, and persists versioned assessments. Its matching remains conservative and does not establish issuer-authenticated canonical payment identity or a general fraud score.

## Current implementation update

- Expo Audio recording and upload are implemented. Faster Whisper Small was loaded from the offline cache and transcribed one 11.5s synthetic English India voice clip. PyAV is pinned below 19 because faster-whisper 1.2.1 is incompatible with PyAV 19. The ASR got the money facts right but misheard “blouse” as “Blau's”; physical-device, human, Tamil and mixed-language audio remain unverified.
- Gemma E4B is the primary local structured extractor, with Qwen 3.5 4B as provider-failure fallback. The user-supplied 12-example benchmark is preliminary; one local Gemma synthetic extraction smoke test also ran. The 100-case rules evaluation is a separate synthetic rules-only benchmark.
- The mobile work form now represents any number of separate payment rows/methods. Voice candidates preserve provenance and require explicit review; editing a value invalidates that acknowledgement.
- Safety corpus follow-up: deterministic handling now separates total/gross/deduction/balance roles, refuses unsupported generic income attribution, and discards instruction-like prefixes when the source statement is clearly delimited. The 100-case rules run reports 0 excess receipts vs labels; extraction is not perfect and is not a production guarantee.
- Customer acknowledgment QR is now rendered in the mobile capture/receivables flow, with a selectable HTTPS/LAN URL and share action. The public API journey is database-tested; scan from a second physical device remains unverified.
- WhatsApp links an authenticated worker's own phone through an expiring one-time code. Text/image captures, expenses and non-income movements now use canonical Stage 1 writes and the outbox; local voice notes use the existing Whisper adapter. Worker-scoped pending/receipt/Inbox queries, unpaid-promise rejection and explicit existing-balance settlement are covered by PostgreSQL tests. After token refresh, Meta accepted a new `hello_world` send and both local/public callback challenges passed; live linked financial capture and real Meta audio transcription remain unverified.
- The self-only `GET /stage2/financial-profile` bridge in Forecast and Passport now exposes reported claim totals, canonical identity status, platform gross/deductions/net, source relationship summary, assessment coverage/findings and latest non-revoked household policy inputs. It is not a lender passport or full Stage 3/4 integration.
- Platform work is gross earnings; deductions and net payout remain distinct. A guarded synthetic-only repair saved the prior Arun state as a claim revision, updated the work version and wrote a Stage 2 correction event. The event was delivered. Persisted results: ₹5,000 work, ₹4,700 reported receipts, ₹0 pending, ₹850 expenses; platform ₹4,300 gross, ₹300 deductions, ₹4,000 net.
- Physical English/Tamil recording, real WhatsApp audio payload transcription, OCR on varied real receipts, second-device QR scan and live linked Meta financial capture remain unverified. Stage 3/4 screens are only partially connected to the thin snapshot bridge.

## Remaining verification limits

- Run a real worker recording, Faster Whisper transcription and Gemma/rules interpretation on a physical phone. The current ASR smoke used synthetic Windows speech and does not measure field quality.
- Scan the acknowledgment QR from a second physical device; verify scope, expiry and response there.
- Live linked Meta capture should be exercised only with the synthetic test worker after the worker account is linked in the app.
- The WhatsApp adapter accepts one amount per draft; multiple split payments should be entered using the mobile form until the conversational schema supports payment arrays.
- WhatsApp webhook events are processed in FastAPI background work after acknowledgment rather than a durable inbound queue; a crash at that boundary can lose a message.
- OCR and WhatsApp voice-note end-to-end use real uploaded Meta/mobile media have not been tested in this session.
- Stage 2 reconciliation uses persisted evidence and conservative relationships; unresolved candidates must not be presented as independently verified canonical payments.
- The mobile universal Inbox remains partial; not all legacy sync, receivable and import actions are combined into one query.
- Forecast/Passport only display a read-only Stage 2 summary; household inputs and institutional consent/sharing workflows are not part of the new bridge.

Three synthetic profiles are seeded in the private development database by `backend/scripts/seed_stage1_demo.py`. The script requires `KANAKKU_DEMO_MODE=true`, marks accounts with `workers.demo_synthetic`, and its reset path deletes only those marked accounts. The mobile UI reads the server marker and displays a fictional-data notice. The flow does not bypass authentication.

## Verification as of 2026-12-18

- Full PostgreSQL-backed backend `pytest -q`: **253 passed, 1 optional SOCKS dependency warning**; Ruff passed.
- Mobile `npm run typecheck`: passed; `npm test -- --runInBand`: **31 suites, 253 tests passed**; Expo lint passed.
- API lifecycle regression: ₹1,500 work, ₹500 cash + ₹400 UPI, ₹600 outstanding, idempotent retry, later settlement, public acknowledgment and Stage 2 outbox assertions passed.
- Local Faster Whisper Small CPU INT8 synthetic English TTS test passed after PyAV compatibility pin. No WER/CER or Tamil/mixed audio quality claim is made.
- One local Gemma structured inference smoke passed; model abstained and the deterministic result remained authoritative.
- 100-case rules evaluation: **75% intent, 89% exact receipt totals, 0 false-received rows**; held-out 20: 95% intent, 100% exact receipt, 0 false-received rows.
- Meta generic inbound was previously confirmed by the user; the callback currently returned HTTP 200 through the active restricted ingress and tunnel. Credentials were not printed. A real linked-worker financial capture remains unverified.
