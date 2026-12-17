# Running KANAKKU on your computer

KANAKKU has two parts: a **server** (Python, in `backend`) and an **app** (React Native with Expo, in `mobile`). Run both, then open the app on an Android phone with **Expo Go**.

Tested with Python 3.13 and Node 22 on Windows 11. Python 3.12 or newer and Node 20 or newer should work.

## 1. Install the tools once

- **Python** 3.12 or newer: https://www.python.org/downloads/ (on Windows, tick "Add python.exe to PATH").
- **Node.js** 22 LTS: https://nodejs.org/
- **Expo Go** on the Android phone, from the Play Store.

The phone and the computer must be on the same Wi-Fi.

## 2. Start the server

Open a terminal in the `backend` folder. For a fresh environment:

```powershell
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements-dev.txt
copy .env.example .env
.venv\Scripts\python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

For this workspace, use the supplied Python 3.13.17 and the project's already installed dependencies instead. The `.venv` launcher points to a Python installation that is not accessible in this environment. From `backend`:

```powershell
$env:PYTHONPATH = (Resolve-Path .venv\Lib\site-packages).Path + ';' + (Resolve-Path .tools\site-packages).Path
..\.tools\python313\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

On macOS or Linux use `python3`, `cp` instead of `copy`, and `.venv/bin/python`.

Leave `.env` as it is: with no database address, the server runs in **test mode** with its own private database, made inside `backend/var` on the first start (the first start takes a minute). In test mode the app shows each login code on screen, so no SMS service is needed.

Check it: http://127.0.0.1:8000/api/v1/health should say `{"server":"ok","database":"ok"}`.

## 3. Start the app

Open a second terminal in the `mobile` folder:

```powershell
npm ci
npx expo start
```

Scan the QR code with Expo Go on the phone. The app reaches the server through Expo, so nothing else needs setting.

If the phone cannot connect, allow Node.js through the Windows firewall (private networks), or run `npx expo start --tunnel`.

## 4. Optional checks

```powershell
# in backend
.venv\Scripts\python -m pytest
# in mobile
npm run typecheck
npm test
```

### Use the project-local Python supplied for this workspace

From `backend`, the extracted Python can use the already installed project venv packages without changing global Python:

```powershell
$env:PYTHONPATH = (Resolve-Path .venv\Lib\site-packages).Path
..\.tools\python313\python.exe -m pytest tests\unit -q
..\.tools\python313\python.exe -m ruff check app tests
```

The development server applies additive database migrations on startup. To run the migration command directly against the configured development database:

```powershell
$env:PYTHONPATH = (Resolve-Path .venv\Lib\site-packages).Path
..\.tools\python313\python.exe -m app.db.migrate
```

## Optional local voice and language models

These downloads are optional for manual capture. Run them from a terminal with access to package/model downloads.

From `backend`, install the pinned local speech and matching dependencies into the backend-local package directory:

```powershell
..\.tools\python313\python.exe -m pip install --target .tools\site-packages faster-whisper==1.2.1 rapidfuzz==3.14.7
```

From `mobile`, install Expo's version-compatible audio recorder:

```powershell
npx expo install expo-audio
```

Install Ollama from its official Windows distribution, then pull the approved local interpreter:

```powershell
ollama pull qwen3.5:4b
ollama run qwen3.5:4b
```

On first launch, Faster Whisper downloads its selected model. Recheck available RAM before running speech recognition and Qwen at the same time. Installing these dependencies does not by itself add the currently missing mobile voice UI or QR renderer; check `docs/STAGE_1_PROGRESS.md` before presenting those features as live.

## Not included

- `.env` files with real keys. WhatsApp, Supabase and the real database are switched off until you add your own keys to `backend/.env` (see the comments in `.env.example` and `docs/DEPLOY-AWS.md`).
- Installed packages (`node_modules`, `.venv`): the steps above install them.
