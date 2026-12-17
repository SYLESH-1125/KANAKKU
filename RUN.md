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
$env:PYTHONPATH = (Resolve-Path .venv\Lib\site-packages).Path + ';' + (Resolve-Path .tools\site-packages).Path
..\.tools\python313\python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 8000
```

The Stage 2 outbox consumer starts with FastAPI by default. Set `KANAKKU_ENABLE_STAGE2_WORKER=false` in `backend/.env` only when intentionally pausing background assessment; the Stage 1 financial capture remains available and events stay pending.

On macOS or Linux use `python3`, `cp` instead of `copy`, and `.venv/bin/python`.

Leave `.env` as it is: with no database address, the server runs in **test mode** with its own private database, made inside `backend/var` on the first start (the first start takes a minute). In test mode the app shows each login code on screen, so no SMS service is needed.

Check it: http://127.0.0.1:8000/api/v1/health should say `{"server":"ok","database":"ok"}`.

## 3. Start the app

Open a second terminal in the `mobile` folder:

```powershell
npm ci
npx expo start
```

Scan the QR code with Expo Go on the phone. The app uses Expo's LAN hostname with FastAPI port `8000` by default (not Metro's port). Set `EXPO_PUBLIC_API_URL` if using a different backend host, or `EXPO_PUBLIC_API_PORT` if using a different API port. Customer links also need a LAN-reachable URL; `localhost` will not work on a second phone.

If the phone cannot connect, allow Node.js through the Windows firewall (private networks), or run `npx expo start --tunnel`.

## 4. Optional checks

```powershell
# in backend
..\.tools\python313\python.exe -m pytest tests\unit -q
# in mobile
npm run typecheck
npm test -- --runInBand
```

For complete local regression verification, run from `backend` with the supplied Python and both existing package directories on `PYTHONPATH`:

```powershell
$root = (Resolve-Path ..).Path
$env:PYTHONPATH = (Resolve-Path .tools\site-packages).Path + ';' + (Resolve-Path .venv\Lib\site-packages).Path
$env:HF_HOME = Join-Path $root '.tools\huggingface'
& "$root\.tools\python313\python.exe" -m ruff check app tests scripts
& "$root\.tools\python313\python.exe" -m pytest -q
```

The API includes worker-scoped Stage 2 snapshot and action endpoints. Use the synthetic worker fixtures only in the configured development/test database. The RBI household screen is informational and does not approve credit. See `docs/STAGE_2_TRUSTGRAPH.md` for endpoint details and the supported source/assessment boundaries.

### Use the project-local Python supplied for this workspace

From `backend`, the extracted Python can use the already installed project venv packages without changing global Python:

```powershell
$env:PYTHONPATH = (Resolve-Path .venv\Lib\site-packages).Path + ';' + (Resolve-Path .tools\site-packages).Path
..\.tools\python313\python.exe -m pytest tests\unit -q
..\.tools\python313\python.exe -m ruff check app tests
```

The development server applies additive database migrations on startup. To run the migration command directly against the configured development database:

```powershell
$env:PYTHONPATH = (Resolve-Path .venv\Lib\site-packages).Path + ';' + (Resolve-Path .tools\site-packages).Path
..\.tools\python313\python.exe -m app.db.migrate
```

## Local voice and language models

Manual capture remains available when inference is disabled. The user reports the dependencies and model caches below are already installed; do not download them again.

From `backend`, install the pinned local speech and matching dependencies into the backend-local package directory:

```powershell
..\.tools\python313\python.exe -m pip install --target .tools\site-packages faster-whisper==1.2.1 rapidfuzz==3.14.7
```

From `mobile`, install Expo's version-compatible audio recorder:

```powershell
npx expo install expo-audio
```

Verify the already installed Ollama service and selected model:

```powershell
ollama list
ollama run gemma4:e4b
```

Gemma E4B is the configured primary; Qwen 3.5 4B is the fallback on provider failure. The user benchmarked both locally; see `docs/VOICE_EVALUATION.md`. The normal test suite and `--mode rules` benchmark do not invoke Ollama.

Offline Whisper cached-model lookup, from `backend`:

```powershell
$env:PYTHONPATH = (Resolve-Path .venv\Lib\site-packages).Path + ';' + (Resolve-Path .tools\site-packages).Path
$env:HF_HOME = (Resolve-Path ..\.tools\huggingface).Path
..\.tools\python313\python.exe -c "from faster_whisper.utils import download_model; print(download_model('small', local_files_only=True, cache_dir='../.tools/huggingface/hub'))"
```

This verifies only cached model resolution, not audio transcription quality. Follow the audio test protocol before claiming voice capture was end-to-end verified.

## Not included

- `.env` files with real keys. WhatsApp, Supabase and the real database are switched off until you configure `backend/.env` (see `backend/.env.example` and `docs/DEPLOY-AWS.md`).
- Installed packages (`node_modules`, `.venv`): the steps above install them.
