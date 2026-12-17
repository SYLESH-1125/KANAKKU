# KANAKKU Stage 1 progress

Last updated: 2026-12-17

## Current environment

- The user supplied Python 3.13.17 x64 at workspace-root `.tools/python313/python.exe`. From `backend`, invoke it as `..\.tools\python313\python.exe`; backend dependencies remain in the project venv and global Python packages were not changed.
- Mobile is Expo SDK 58 / React Native / TypeScript / Expo Router / SQLite. Backend is FastAPI / Pydantic / PostgreSQL / psycopg.
- Smoke-test servers started by this work have been stopped; the existing `:8000` service was not modified.
- Baseline backup is outside the repository at `%TEMP%/kanakku-stage1-baseline-20261217-173507.zip`; no Git metadata is present at workspace root.
- Backend full suite still cannot start its bundled PostgreSQL in this sandbox (`pg_ctl: could not create restricted token`, Windows error 87). The independently runnable unit suite passes.
- Network restrictions reject pip/npm downloads. `faster-whisper`, `rapidfuzz`, and Expo `expo-audio` are not installed in this workspace. Ollama is not installed. Speech recording/transcription and local Qwen therefore remain blocked on those approved dependencies and model installation.
- Latest available resource check: NVIDIA RTX 4050 with 5,903 MiB free VRAM, C: with 35.7 GB free, and Windows memory counter reporting about 5,015 MB available RAM. CIM/systeminfo access was denied by the sandbox. The earlier check had about 3.8 GB available RAM; recheck before loading Whisper and Qwen together.
- Retry after the user asked “try now”: C: has about 39.8 GB free and RTX 4050 has 5,880 MiB free VRAM. Ollama is still not installed. PyPI access fails with Windows `WinError 10013`; npm registry access fails with `EACCES`. No dependency or model download completed. The backend `.venv` launcher references an inaccessible system Python, but the supplied workspace Python runs the existing backend dependencies through `PYTHONPATH` (`uvicorn 0.58.0`, CPython 3.13.17).

## Milestones

| Milestone | State | Evidence / remaining work |
|---|---|---|
| 0. Baseline and migration safety | TESTED (environment-limited) | Additive migrations 0006–0011 applied. Existing tests were run; bundled Postgres cannot start under current sandbox. |
| 1. Financial domain, streams and services | TESTED | Financial claim model, seven occupation templates, worker-scoped streams and service catalogue. Live API capture smoke test passed. |
| 2. Manual work/payment vertical slice | VERIFIED END TO END (API), mobile code tested | ₹1,500 obligation, ₹500 cash + ₹400 UPI → ₹600 outstanding; safe retry; later ₹600 settlement → zero outstanding; work and payment stored separately. Pending payments and later-payment form now appear in Stage 1 screen. Physical-device UI not yet exercised. |
| 3. Rules, provenance and drafts | TESTED (backend unit) | Deterministic English/Tamil/mixed-language candidate parser, typed interpretation, field uncertainty, service matching, bounded optional provider adapters. It produces drafts; manual review/persistence remains the commit boundary. |
| 4. Local ASR and Qwen setup | BLOCKED | Python package downloads were denied by network sandbox. Ollama is absent. No model benchmarks have been claimed. |
| 5. Mobile voice and review | BLOCKED | Needs `expo-audio`, `faster-whisper`, and local model setup. Text interpretation API and manual fallback exist. |
| 6. OCR, evidence and customer acknowledgment | PARTIAL | Evidence upload/link is idempotent and emitted to outbox; synthetic file access was smoke-tested. Scoped 3-day customer link is one-use, stores separate response, emits `counterparty.responded`, and replay returns 410. Worker can refresh response status. QR rendering and OCR-to-existing-claim suggestion UI are not implemented. |
| 7. Inbox, imports and Stage 2 outbox | PARTIAL | Local pending capture queue and server receivables render in Stage 1 screen. Expense/movement routes and CSV import endpoint persist separately and were exercised over HTTP. CSV records remain unclassified source observations; mobile upload/review UI, classification, and dedicated unified Inbox remain. Work, expense, movement, evidence, import and acknowledgment writes queue outbox events atomically. |
| 8. Demo accounts and fixtures | TESTED (local development DB) | Three tagged synthetic accounts seeded reproducibly, verified by expected aggregate totals and normal OTP login. Meena has watermarked synthetic evidence and an unanswered acknowledgment. Reset only removes accounts tagged `demo_synthetic=true`. |
| 9. Integrated verification and demo guide | IN PROGRESS | Backend unit tests, mobile suite and selected live API journeys pass. Voice, QR, CSV review UI, OCR claim matching, full DB suite and physical-device end-to-end run remain. |

## Latest retry

- User requested a retry of blocked model/package setup. Python and npm package download attempts were repeated; both were denied by OS socket policy (`WinError 10013` for PyPI, `EACCES` for npm). Ollama remains absent. The environment therefore still cannot install Expo Audio, Faster Whisper, RapidFuzz, or download the local Qwen/Whisper models.
- The supplied interpreter was checked again. From `backend`, `..\.tools\python313\python.exe -m uvicorn --version` works when `PYTHONPATH` includes the existing venv packages. `backend\.venv\Scripts\python.exe` currently errors because its base Python installation is inaccessible. `RUN.md` now gives the tested invocation for this workspace.
- Before the CSV addition, offline regression verification passed with backend Ruff, backend unit suite **82 passed**, mobile typecheck and **27 suites / 244 tests**; no migrations were then pending. Following the CSV addition, the backend suite is **90 passed** and migration 0011 is applied as recorded below.
- Offline CSV work completed after the retry: added additive migration `0011_stage1_import_idempotency.sql`, a bounded 2 MB / 500-row CSV endpoint, strict UTF-8/amount/date validation, stable idempotency, worker-scoped source observations and atomic Stage 2 import events. No CSV row is automatically classified as income. Migration 0011 applied. Live HTTP smoke test: 2 rows imported as `NEEDS_REVIEW`, identical retry returned the same batch, altered file with the same request ID returned 409, and the temporary worker was erased.

## Verification executed

- From `backend`: `..\.tools\python313\python.exe -m ruff check app tests` — passed.
- From `backend`: `..\.tools\python313\python.exe -m pytest tests/unit -q` — **90 passed** (includes CSV parser validation tests).
- From `backend`: `..\.tools\python313\python.exe -m app.db.migrate` — migration `0011_stage1_import_idempotency.sql` applied.
- Mobile: `npm run typecheck` — passed after the latest Stage 1 screen edits.
- Mobile: focused ESLint on Stage 1 screen and API — passed.
- Mobile: `npm test -- --runInBand` — **27 suites, 244 tests passed**.
- Full backend suite using the supplied Python: **88 passed, 2 failed, 98 errors**. Failed and errored API setup traces to the bundled PostgreSQL process being denied by the sandbox (`pg_ctl` restricted-token failure); the full DB-backed suite remains unverified.
- Live synthetic HTTP test on the local database: created a work claim and acknowledgment request; customer page 200; response 200; second response 410; synthetic account removed.
- Live synthetic HTTP test: expense and cash deposit movement persisted to separate tables; identical expense retry returned the same record; synthetic account removed.
- Demo seed verification: three tagged accounts; Meena totals 525,000/465,000 paise with 60,000 outstanding and one evidence link/one pending acknowledgment; Arun 470,000 reported and 85,000 expenses; Ramesh 250,000 work, 170,000 reported and 40,000 expenses. Meena OTP sign-in, streams, receivable and server demo marker were verified.
- CSV import API test: authenticated temporary worker uploaded two synthetic rows; both were saved as review-only observations, the same request replay returned the same batch, altered data under the same request ID returned 409, and the temporary account was erased.

## Manual actions needed to unlock local AI and microphone capture

In a network-enabled terminal, from `mobile`:

```powershell
npx expo install expo-audio
```

From `backend` (the interpreter is in the workspace root):

```powershell
uv pip install --python ..\.tools\python313\python.exe --target .tools\site-packages faster-whisper==1.2.1 rapidfuzz==3.14.7
```

Install Ollama from its official Windows installer and then run:

```powershell
ollama pull qwen3.5:4b
```

These actions are not required for manual capture or rules-only interpretation. Check free RAM and disk again before loading large-v3-turbo and Qwen concurrently; only 3.8 GB RAM was free at the initial machine inspection, despite 6 GB GPU memory.
