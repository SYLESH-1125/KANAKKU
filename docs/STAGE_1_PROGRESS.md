# KANAKKU implementation progress

Updated: 2026-12-18. Last committed checkpoint: `d6f6b6d`; current work adds canonical WhatsApp capture and a self-only reconciled-profile bridge.

## Current completion matrix

| Area | Status | Verified evidence / limitation |
|---|---|---|
| Expo/FastAPI/PostgreSQL foundation | LOCAL_VERIFIED | Python 3.13.17 runs from `.tools/python313`; disposable PostgreSQL starts and full backend tests pass. |
| Financial work/payment domain | LOCAL_VERIFIED | Additive migrations apply during isolated app startup; database-backed tests pass. |
| Manual capture, split payments, receivables | API VERIFIED | HTTP test creates ₹1,500 work, records ₹500 cash + ₹400 UPI, checks ₹600 outstanding, retries idempotently, then settles the same work. |
| Expenses and non-income movements | IMPLEMENTED; TESTED | Separate API/storage/outbox contracts; full suite passes. Physical UI flow unverified. |
| Deterministic multilingual rules | IMPLEMENTED; PARTIAL ACCURACY | 100-case synthetic rules evaluation: 75% intent, 89% exact receipt totals, 0 false receipt rows among no-receipt fixtures; this is not production accuracy. |
| Gemma E4B / Qwen fallback | LOCAL VERIFIED | One synthetic Gemma structured extraction completed. Gemma abstained on intent; rules preserved the ₹1,500 work value and ₹500/₹400 split. Abstention is not treated as a contradiction. User benchmark remains preliminary (12 cases). |
| Mobile voice capture | IMPLEMENTED; DEVICE UNVERIFIED | Expo Audio recording, playback, retry, upload and review code exists; TypeScript/Jest/focused ESLint pass. Physical phone journey untested. |
| Faster Whisper | SYNTHETIC ENGLISH ASR SMOKE VERIFIED | Existing offline Small model transcribed an 11.5s Windows en-IN TTS WAV on CPU INT8/four threads after pinning compatible PyAV. Amounts/methods and future due status survived deterministic parsing; the service name was misheard. Human, Tamil and physical-phone audio remain unverified. |
| OCR/document understanding | SYNTHETIC IMAGE OCR LOCAL_VERIFIED | RapidOCR actually read a generated, watermarked demo receipt image; parsed INR 400.00, successful incoming UPI and a UPI reference. The database mismatch integration uses deterministic OCR-line fixtures to verify persistence/review; varied real documents remain unverified. |
| Evidence/customer acknowledgment | API VERIFIED; QR RENDERED, DEVICE SCAN UNVERIFIED | Database-backed flow creates scoped link, opens the public page, accepts a response and updates worker status. Mobile now displays and shares a QR/link. Physical second-device scan remains untested. |
| CSV history import | LOCAL_VERIFIED | Mobile now picks a CSV, validates required columns, previews rows and submits with a stable request ID. Backend persists row-level source observations and duplicate-safe batches; imported credits remain unclassified. Mobile classification remains a later action. |
| Unified Income Inbox | PARTIAL / LOCAL_VERIFIED | Mobile Stage 2 inbox lists actionable findings and records versioned worker responses. It does not yet merge all legacy sync/receivable/import queues into one server query. |
| Stage 2 reconciliation | MINIMUM ENGINE LOCAL_VERIFIED | Durable outbox consumer creates normalized observations, claim-scoped payment identities, relationships, OCR/customer findings, P/A/E-labeled limited support, actions and versioned snapshots. It is not a fraud engine and does not establish issuer-authenticated canonical payment identities. See `STAGE_2_TRUSTGRAPH.md`. |
| Worker TrustGraph and clarification reassessment | LOCAL_VERIFIED | Worker-scoped graph endpoints return persisted assessed work, configured occupation/income stream, payer when present, claims, OCR observations, findings, worker responses and relationship explanations. Mobile lets a worker select saved work and inspect linked nodes/edges. A version-checked Inbox response triggers reassessment, persists separately from the original claim and emits an idempotent downstream update. API tests validate graph content, cross-worker 404, response persistence and event creation; mobile interaction test validates selection. No admin/reviewer cross-worker tooling. |
| RBI household assessment | API LOCAL_VERIFIED | Household/member/income/debt/expense declarations persist with consent checks; internal transfers and future financed activity are excluded from income totals. Deterministic microfinance screen covers threshold, repayment ratio and residual cash separately. Not lender approval. |
| Stage 3 intelligence | LEGACY / PARTIAL | Existing insights/forecast/readiness use legacy mobile records, not reconciled Stage 1 claims. |
| Stage 4 opportunities/passport | LEGACY / PARTIAL | Existing screens exist; consent-scoped canonical claim sharing and institutional response workflow are incomplete. |
| Demo personas | DATABASE TOTALS VERIFIED | Persisted after guarded synthetic Arun correction: Meena four events ₹5,250 work / ₹4,650 reported / ₹600 pending; Arun two events ₹5,000 gross work / ₹4,700 reported / ₹0 pending, including ₹4,300 platform gross, ₹300 deductions and ₹4,000 net payout; Ramesh two events ₹2,500 work / ₹1,700 reported / ₹800 pending. No demo account was reset. |
| WhatsApp Cloud API | PROVIDER LIVE_VERIFIED; LINKED WRITE LOCAL_VERIFIED | Refreshed token accepted by Meta; backend and ingress reloaded `.env` while preserving the active tunnel; callback challenge passed; Meta accepted the post-refresh hello_world test. User confirmed an earlier real unlinked `Hi`; a fresh post-restart reply is pending. Local DB tests cover secure linking and canonical Stage 1 writes/outbox. Live linked financial capture and real Meta voice-note transcription remain unverified. |
| Stage 3/4 read bridge | PARTIAL / LOCAL_VERIFIED | Self-only `GET /stage2/financial-profile` and mobile summary expose payment claim totals, canonical identity counts, platform gross/deductions/net, source relationship summary, assurance coverage/findings and latest non-revoked household screen inputs/results. This is a limited bridge, not full Stage 3/4 or a lender passport. |

## Environment and model configuration

- Python: `.tools/python313/python.exe` (3.13.17 x64).
- Mobile: Expo SDK 58, React Native, TypeScript, Expo Router, Zustand, SQLite, SecureStore and Expo Audio.
- Backend: FastAPI, Pydantic, PostgreSQL, Psycopg.
- ASR: Faster Whisper Small multilingual, CPU INT8, four threads, offline cache.
- LLM: Ollama `gemma4:e4b` primary, `qwen3.5:4b` fallback. Qwen 9B is not required.
- Groq/Gemini remain optional. One synthetic local Gemma inference was run; no batch benchmark was run in this pass.

## Verification from this pass

- Full PostgreSQL-backed backend suite: `.tools/python313/python.exe -m pytest -q` — **254 passed, 1 optional SOCKS dependency warning** after Stage 2 event, household, WhatsApp and platform-claim changes.
- Stage 1 API lifecycle test: included in the suite; work, two payments, idempotent retry, later settlement, public acknowledgment and outbox assertions passed.
- Ruff: `.tools/python313/python.exe -m ruff check app tests scripts` — **passed**.
- Mobile TypeScript: `npm run typecheck` — **passed** after adding the TrustGraph view.
- Mobile Jest: **31 suites, 253 tests passed**, including TrustGraph selection and relationship inspection.
- Mobile Expo lint: **passed** after adding the TrustGraph view.
- Offline Whisper initialization and one synthetic English TTS transcription — **passed**. PyAV 19 incompatibility was found and resolved with `av>=11,<19` (local version 18.1.1).
- Ollama API connection and Gemma structured inference — **passed** on synthetic text. Rules retained the supported financial facts; worker confirmation is still required.
- WhatsApp regression tests — **22 passed** (full suite includes them); credential-free state is safely disabled and Meta is not called.
- WhatsApp current focused suite — **23 passed**; full PostgreSQL-backed backend suite — **253 passed**. Local tests cover canonical text/image saves, voice adapter routing via a stubbed ASR, expense/transfer separation, unpaid/future rejection, explicit existing-receivable settlement, read-only balance/receipt queries and outbox consumption. Ruff passed.
- Latest full PostgreSQL backend regression after platform correction/bridge and end-to-end test updates: **254 passed, 1 optional SOCKS dependency warning**; targeted Stage 2 + WhatsApp suite: **33 passed**; Ruff passed.
- Mobile current regression — **31 suites, 253 tests passed**; TypeScript and Expo lint passed with the reconciled-summary panel. No phone-device workflow was performed in this pass.
- Live callback check — local backend port 8000, webhook-only ingress port 8001 and `cloudflared` were running; callback verification challenge returned HTTP 200. No secret value was printed. User-confirmed generic live inbound reply remains the only real message-response verification.
- WhatsApp ingress, readiness and webhook regression tests — **30 passed** in the focused run after token-log redaction. The real configured phone-number readiness check returned `WhatsApp settings accepted by Meta.` Meta callback verification succeeded; a real inbound `Hi` reached the backend, was persisted, and the user confirmed receiving a generic bot reply. Some additional attempts received Meta error 131030.
- Post-refresh live check: Meta readiness accepted the updated token; API and ingress were restarted, with the existing Cloudflare process left running. Local and public callback challenge checks returned HTTP 200. A new `hello_world` outbound request was accepted by Meta; actual delivery is pending recipient confirmation. The user is sending a fresh inbound `Hi` after restart.
- Platform accounting regression: gross work value, fees and net payout are distinct. Current synthetic Arun DB state was corrected with a preserved revision and delivered Stage 2 correction event; verified persisted work ₹5,000 / reported receipts ₹4,700 / pending ₹0; platform ₹4,300 gross / ₹300 deductions / ₹4,000 net; expenses ₹850.
- Actual local RapidOCR on a generated watermarked receipt image read the payment-success text, INR 400.00, incoming direction, UPI method and reference. The image was synthetic test data; no real customer's receipt was used.
- Mobile CSV preview — **3 focused tests passed**; TypeScript and Expo lint passed; full mobile Jest — **29 suites, 250 tests passed**.
- Latest 100-case rules-only evaluation: **75% intent**, **89% exact receipt totals**, **0 false-received rows**; held-out 20: **95% intent, 100% exact receipt, 0 false-received rows**. This is a synthetic parser benchmark, not production accuracy.
- Physical phone recording, real Tamil/mixed speech quality, external Meta WhatsApp, second-device QR scan, live provider source adapters and production lender integrations remain unverified.

## Dependency audit

- `npm audit --json`: **26 moderate, 0 high, 0 critical** across the full mobile dependency tree.
- `npm audit --omit=dev --json`: **24 moderate, 0 high, 0 critical**. Findings include the Expo SDK/dependency chain and `react-native-svg`/`react-native-qrcode-svg`; Jest's direct findings are test tooling, though its transitive tree remains in npm's audit result. npm's suggested Expo 52 and SVG 10 downgrades are incompatible with the current Expo SDK 58 application, so no blind changes were applied. A compatible targeted dependency review remains open.

## Remaining work

1. Verify audio record/upload/transcription on a physical phone using the LAN backend address; measure English, Tamil and mixed-language output.
2. Scan the customer acknowledgment QR from a second device. The HTTP lifecycle is database-tested, but device QR rendering is not.
3. Merge older sync/receivable queues with Stage 2 actions in the unified Income Inbox.
4. Add issuer-authenticated source adapters and stronger canonical payment matching only after authorized provider access; current identity grouping is claim-scoped or a weak reference candidate.
5. Verify linked WhatsApp financial capture through a synthetic worker after the fresh inbound reply; local link/capture/Stage 2 tests pass, but a live linked message has not been sent.
6. Physical-device audio, real receipt scan and second-device customer QR scan remain manual acceptance items.
7. A durable inbound WhatsApp work queue is not implemented; webhook events are deduplicated before background processing, so a process crash after HTTP 200 remains a recovery risk. The Quick Tunnel hostname is temporary; use synthetic data only.
