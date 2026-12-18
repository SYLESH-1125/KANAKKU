# Running KANAKKU on your computer

KANAKKU has two parts: a **server** (Python, in `backend`) and an **app** (React Native with Expo, in `mobile`). Run both, then open the app on an Android phone with **Expo Go**.

Tested with Python 3.13 and Node 22 on Windows 11. Python 3.12 or newer and Node 20 or newer should work.

## 1. Install the tools once

- **Python** 3.12 or newer: https://www.python.org/downloads/ (on Windows, tick "Add python.exe to PATH").
- **Node.js** 22 LTS: https://nodejs.org/
- **Expo Go** on the Android phone, from the Play Store.

The phone and computer must be on the same Wi-Fi. The API must bind to `0.0.0.0` so a physical phone can reach it; Ollama stays on backend loopback.

## 2. Start the server

Open a terminal in the `backend` folder. For a fresh environment:

```powershell
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements-dev.txt
copy .env.example .env
.venv\Scripts\python -m uvicorn app.main:app --host 0.0.0.0 --port 8000
```

For this workspace, use the supplied Python 3.13.17 and the project's already installed dependencies instead. The `.venv` launcher points to a Python installation that is not accessible in this environment. From `backend`:

```powershell
& .\start-dev.ps1
```

The script checks for a running server and uses the correct package order. The equivalent manual command is:

```powershell
$env:PYTHONPATH = (Resolve-Path .venv\Lib\site-packages).Path + ';' + (Resolve-Path ..\.tools\voice-site).Path
$env:HF_HOME = (Resolve-Path ..\.tools\huggingface).Path
..\.tools\python313\python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 8000
```

Keep `.venv\Lib\site-packages` first. The old `backend/.tools/site-packages` copy has administrator-only files and must not be placed on the normal user's Python path. The dedicated ignored `.tools/voice-site` contains the pinned speech dependencies. Check `& '..\.tools\python313\python.exe' -c 'import click, uvicorn, faster_whisper, av; print(av.__version__)'` if startup fails. The expected PyAV version is 18.1.1.

The Stage 2 outbox consumer starts with FastAPI by default. Set `KANAKKU_ENABLE_STAGE2_WORKER=false` in `backend/.env` only when intentionally pausing background assessment; the Stage 1 financial capture remains available and events stay pending.

For WhatsApp webhook verification, a GET with a missing or incorrect webhook verify token must return HTTP 403. A GET using the token configured in `backend/.env` must return HTTP 200 and echo the challenge. This token is separate from the Meta API access token; do not paste either into logs or chat. Keep the restricted ingress and tunnel on their existing processes when restarting only FastAPI.

On macOS or Linux use `python3`, `cp` instead of `copy`, and `.venv/bin/python`.

Leave `.env` as it is: with no database address, the server runs in **test mode** with its own private database, made inside `backend/var` on the first start (the first start takes a minute). In test mode the app shows each login code on screen, so no SMS service is needed.

Check it: http://127.0.0.1:8000/api/v1/health should say `{"server":"ok","database":"ok"}`.

## 3. Start the app

Open a second terminal in the `mobile` folder:

```powershell
npm ci
npx expo start
```

Scan the QR code with Expo Go on the phone. The app uses Expo's LAN hostname with FastAPI port `8000` by default (not Metro's port). Expo web uses the browser hostname with FastAPI port `8000`, so `http://localhost:8082` calls `http://localhost:8000/api/v1`. Set `EXPO_PUBLIC_API_URL` if using a different backend host, or `EXPO_PUBLIC_API_PORT` if using a different API port. For a LAN-hosted web page, set `KANAKKU_CORS_ORIGINS` to its exact origin before starting FastAPI. Customer links also need a LAN-reachable URL; `localhost` will not work on a second phone.

On a fresh phone, `/` opens the welcome flow. After the worker finishes or skips onboarding, it opens Home. Sign-in starts from the welcome flow or Profile; a returning worker goes to Home, while a new worker continues setup. Interrupted legacy-record sync retains local records and retries separately. Stage 1 capture, Income Inbox and TrustGraph require a valid server session. A link to a protected page before onboarding returns to the welcome screen.

If Expo Go still shows an older route after updating the app, stop the **Expo** terminal with Ctrl+C, then run `npx expo start --clear` from `mobile` and reopen the project QR. This clears Metro's bundle cache; it does not erase the phone's SQLite records or server data. The startup warning `Protected guard blocks the route` was caused by a missing welcome/Home redirect and is fixed in the root layout. A standalone `GO_BACK` warning was caused by navigating back after the login route disappeared; login now selects Home explicitly. Do not clear app storage just to fix these routing warnings.

If the phone cannot connect, allow Node.js through the Windows firewall (private networks), or run `npx expo start --tunnel`.

## 4. Optional checks

```powershell
# in backend
..\.tools\python313\python.exe -m pytest tests\unit -q
# in mobile
npm run typecheck
npm test -- --runInBand
```

For complete local regression verification, run from `backend` with the supplied Python and the venv and voice package directories on `PYTHONPATH`:

```powershell
$root = (Resolve-Path ..).Path
$env:PYTHONPATH = (Resolve-Path .venv\Lib\site-packages).Path + ';' + (Resolve-Path ..\.tools\voice-site).Path
$env:HF_HOME = Join-Path $root '.tools\huggingface'
& "$root\.tools\python313\python.exe" -m ruff check app tests scripts
& "$root\.tools\python313\python.exe" -m pytest -q
```

The API includes worker-scoped Stage 2 snapshot and action endpoints. Use the synthetic worker fixtures only in the configured development/test database. The RBI household screen is informational and does not approve credit. See `docs/STAGE_2_TRUSTGRAPH.md` for endpoint details and the supported source/assessment boundaries.

For the isolated synthetic demo database, enable `KANAKKU_DEMO_MODE=true` in a terminal, then run `& "$(Resolve-Path ..\.tools\python313\python.exe)" -m scripts.seed_stage1_demo` from `backend` with the project `PYTHONPATH` above. Re-running the seed leaves existing demo accounts unchanged. `-m scripts.seed_stage1_demo --enrich` idempotently adds the watermarked receipt observations, bank CSV observation, mismatch case and household fixture to an older demo seed without changing financial totals. Use `--reset` only when intentionally rebuilding *synthetic* accounts in a disposable demo database; it deletes those accounts and their demo attachments. The app's Stage 1 save result links to the transaction TrustGraph and Income Inbox. Stage 2 also exposes `/api/v1/stage2/financial-profile` and authenticated transaction, worker and household graph routes.

### Use the project-local Python supplied for this workspace

From `backend`, the extracted Python can use the already installed project venv packages without changing global Python:

```powershell
$env:PYTHONPATH = (Resolve-Path .venv\Lib\site-packages).Path + ';' + (Resolve-Path ..\.tools\voice-site).Path
..\.tools\python313\python.exe -m pytest tests\unit -q
..\.tools\python313\python.exe -m ruff check app tests
```

The development server applies additive database migrations on startup. To run the migration command directly against the configured development database:

```powershell
$env:PYTHONPATH = (Resolve-Path .venv\Lib\site-packages).Path + ';' + (Resolve-Path ..\.tools\voice-site).Path
..\.tools\python313\python.exe -m app.db.migrate
```

## Local voice and language models

Manual capture remains available when inference is disabled. This workspace already has the model caches; teammates on another laptop need a one-time local model download.

For a fresh laptop, the `requirements-dev.txt` installation above already includes the pinned speech and matching packages. The following project-local command is only for this existing workspace if those packages are missing:

```powershell
..\.tools\python313\python.exe -m pip install --target ..\.tools\voice-site --no-compile faster-whisper==1.2.1 rapidfuzz==3.14.7 av==18.1.1
```

The existing `mobile/package-lock.json` already includes Expo Audio; `npm ci` installs it. For a fresh local Ollama installation, pull the two configured models once:

```powershell
ollama pull gemma4:e4b
ollama pull qwen3.5:4b
```

Verify the already installed Ollama service and selected model:

```powershell
ollama list
ollama run gemma4:e4b
```

Gemma E4B is the configured primary; Qwen 3.5 4B is the fallback on provider failure. The user benchmarked both locally; see `docs/VOICE_EVALUATION.md`. The normal test suite and `--mode rules` benchmark do not invoke Ollama.

Offline Whisper cached-model lookup, from `backend`:

```powershell
$env:PYTHONPATH = (Resolve-Path .venv\Lib\site-packages).Path + ';' + (Resolve-Path ..\.tools\voice-site).Path
$env:HF_HOME = (Resolve-Path ..\.tools\huggingface).Path
..\.tools\python313\python.exe -c "from faster_whisper.utils import download_model; print(download_model('small', local_files_only=True, cache_dir='../.tools/huggingface/hub'))"
```

This verifies only cached model resolution, not audio transcription quality. Follow the audio test protocol before claiming voice capture was end-to-end verified.

On a teammate's fresh laptop, create the cache before the first voice request. From `backend`, after installing `requirements-dev.txt`:

```powershell
New-Item -ItemType Directory -Force ..\.tools\huggingface\hub | Out-Null
$env:HF_HOME = (Resolve-Path ..\.tools\huggingface).Path
.venv\Scripts\python -c "from faster_whisper.utils import download_model; download_model('small', local_files_only=False, cache_dir='../.tools/huggingface/hub')"
```

Then keep `KANAKKU_ASR_LOCAL_FILES_ONLY=true` in `backend/.env` so the demo uses the cached multilingual model. On this supplied workspace, use `..\.tools\python313\python.exe` and the `PYTHONPATH` shown earlier instead of `.venv\Scripts\python`.

## Not included

- `.env` files with real keys. WhatsApp, Supabase and the real database are switched off until you configure `backend/.env` (see `backend/.env.example` and `docs/DEPLOY-AWS.md`).
- Installed packages (`node_modules`, `.venv`): the steps above install them.
