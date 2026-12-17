# KANAKKU implementation progress

Updated: 2026-12-17. Baseline commit: `ea7b311`.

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
| OCR/document understanding | PARTIAL | Existing RapidOCR and evidence upload exist. OCR-to-existing-claim mismatch review is incomplete. |
| Evidence/customer acknowledgment | API VERIFIED; QR RENDERED, DEVICE SCAN UNVERIFIED | Database-backed flow creates scoped link, opens the public page, accepts a response and updates worker status. Mobile now displays and shares a QR/link. Physical second-device scan remains untested. |
| CSV history import | BACKEND IMPLEMENTED; MOBILE REVIEW PARTIAL | Import persists review-only source observations and is idempotent; mobile row review/classification is incomplete. |
| Unified Income Inbox | PARTIAL | Receivables and sync information exist, but requested all-action inbox is incomplete. |
| Stage 2 reconciliation | HANDOFF IMPLEMENTED; ENGINE MISSING | Atomic outbox events are asserted in the API test; no canonical-payment/reconciliation consumer assesses evidence. |
| Stage 3 intelligence | LEGACY / PARTIAL | Existing insights/forecast/readiness use legacy mobile records, not reconciled Stage 1 claims. |
| Stage 4 opportunities/passport | LEGACY / PARTIAL | Existing screens exist; consent-scoped canonical claim sharing and institutional response workflow are incomplete. |
| Demo personas | IMPLEMENTED IN PRIOR WORK; NOT RESEEDED THIS PASS | Synthetic demo fixture work is documented; this verification did not reset or reseed demo data. |
| WhatsApp Cloud API | CODE PATH LOCAL-TESTED; META BLOCKED | Signature, verification, linking, text/photo draft flow and fake sender tests pass. Provider now has explicit `KANAKKU_ENABLE_WHATSAPP=false` default. Live Meta remains off; no Meta credentials or public HTTPS webhook are configured. |

## Environment and model configuration

- Python: `.tools/python313/python.exe` (3.13.17 x64).
- Mobile: Expo SDK 58, React Native, TypeScript, Expo Router, Zustand, SQLite, SecureStore and Expo Audio.
- Backend: FastAPI, Pydantic, PostgreSQL, Psycopg.
- ASR: Faster Whisper Small multilingual, CPU INT8, four threads, offline cache.
- LLM: Ollama `gemma4:e4b` primary, `qwen3.5:4b` fallback. Qwen 9B is not required.
- Groq/Gemini remain optional. One synthetic local Gemma inference was run; no batch benchmark was run in this pass.

## Verification from this pass

- Full PostgreSQL-backed backend suite: `.tools/python313/python.exe -m pytest -q` — **225 passed** after the PyAV pin and future-balance regression fix.
- Stage 1 API lifecycle test: included in the suite; work, two payments, idempotent retry, later settlement, public acknowledgment and outbox assertions passed.
- Ruff: `.tools/python313/python.exe -m ruff check app tests scripts` — **passed**.
- Mobile TypeScript: `npm run typecheck` — **passed**.
- Mobile Jest: **28 suites, 247 tests passed**.
- Focused ESLint on changed Stage 1 mobile/API files — **passed**.
- Offline Whisper initialization and one synthetic English TTS transcription — **passed**. PyAV 19 incompatibility was found and resolved with `av>=11,<19` (local version 18.1.1).
- Ollama API connection and Gemma structured inference — **passed** on synthetic text. Rules retained the supported financial facts; worker confirmation is still required.
- WhatsApp regression tests — **22 passed** (full suite includes them); credential-free state is safely disabled and Meta is not called.
- Latest 100-case rules-only evaluation: **75% intent**, **89% exact receipt totals**, **0 false-received rows**; held-out 20: **95% intent, 100% exact receipt, 0 false-received rows**. This is a synthetic parser benchmark, not production accuracy.
- Physical phone recording, real Tamil/mixed speech quality, external Meta WhatsApp, second-device QR scan and cross-stage assessed end-to-end remain unverified.

## Remaining work

1. Verify audio record/upload/transcription on a physical phone using the LAN backend address; measure English, Tamil and mixed-language output.
2. Scan the customer acknowledgment QR from a second device. The HTTP lifecycle is database-tested, but device QR rendering is not.
3. Complete OCR-to-claim discrepancy review, mobile CSV row review and the unified Inbox.
4. Implement the Stage 2 reconciliation consumer before presenting evidence assessment or canonical payments as functional.
5. Connect Stage 3/4 outputs to appropriately assessed Stage 2 records before using them for financial decisions.
