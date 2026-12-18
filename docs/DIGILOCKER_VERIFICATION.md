# Simulated DigiLocker e-Shram verification

This is a **local demonstration**, not a government connection or identity proof. It never calls DigiLocker, API Setu, e-Shram or an SMS provider. All six identities and e-Shram UANs are synthetic. e-Shram UAN is unrelated to EPFO UAN. The result is always labelled **Verified (Demo)** and does not grant access, scheme eligibility, income verification or lending decisions.

## Architecture

```mermaid
flowchart LR
  P[Expo profile] --> M[Expo simulated authorization]
  M --> A[FastAPI authenticated verification API]
  A --> S[(PostgreSQL session and masked result)]
  A --> D[MockDigiLockerProvider: synthetic fixtures]
  D --> A
  A --> P
```

```mermaid
sequenceDiagram
  participant W as Worker
  participant UI as Expo demo pages
  participant API as FastAPI
  participant DB as PostgreSQL
  participant Mock as Mock provider
  W->>UI: Verify with DigiLocker
  UI->>API: POST /initiate with KANAKKU session
  API->>DB: Store worker-bound session and hashed state
  API-->>UI: Session ID, state, fixed local authorization route
  W->>UI: Select synthetic identity; request demo OTP
  UI->>API: POST /mock/send-otp
  W->>UI: Enter displayed 123456
  UI->>API: POST /mock/verify-otp
  W->>UI: Read notice and explicitly consent
  UI->>API: POST /mock/consent
  API->>DB: Record consent and hashed single-use code
  API-->>UI: Short-lived code and state
  UI->>API: GET /callback with code, state and worker session
  API->>DB: Lock session; consume code
  API->>Mock: Retrieve synthetic issued card
  API->>DB: Validate and save masked status
  API-->>UI: Demo result and reference
```

## Local setup

Use the existing backend and mobile setup in [RUN.md](../RUN.md). In `backend/.env`, set a new persistent random local secret and these flags:

```env
KANAKKU_DATABASE_URL=
KANAKKU_SECRET=<your own random value, kept only in backend/.env>
KANAKKU_DEMO_MODE=true
KANAKKU_DIGILOCKER_MOCK_ENABLED=true
KANAKKU_DIGILOCKER_MODE=mock
KANAKKU_DIGILOCKER_SESSION_TTL=600
```

Never copy the angle-bracket placeholder literally. Generate a secret locally with `python -c "import secrets; print(secrets.token_urlsafe(48))"` and put it only in `.env`. Leave `KANAKKU_DATABASE_URL` empty for the existing private development PostgreSQL configuration. The app automatically applies additive migrations `0022_digilocker_mock.sql` and `0023_digilocker_mock_rls.sql` in development; for a separately configured database run `python -m app.db.migrate` under the project's Python environment before starting the API.

The feature is disabled unless **all** of these are true: local development database mode, demo mode, mock flag and mock mode. The backend also requires a persistent secret to keep UAN fingerprints stable across restarts. `real` mode never silently falls back to mock. Do not expose this development API publicly.

In Expo, sign in normally, open **Profile → e-Shram Verification → Verify with DigiLocker**. Select an identity, request the demo OTP, enter **123456**, grant consent, then view the result. No SMS is sent. You can deny or cancel. The screen is linked only in development builds.

## Synthetic identities

| Identity | Expected result |
| --- | --- |
| Arun Kumar, UAN `000000001234`, construction worker, Tamil Nadu | Verified (Demo) |
| Lakshmi Devi, UAN `000000005678`, domestic worker, Tamil Nadu | Verified (Demo) |
| Rajesh Kumar | No document |
| Priya Sharma | Inactive document |
| Suresh Babu | Selected identity and document name disagree |
| Karthik Raj | Simulated provider unavailable |
| Demo Timeout | Simulated network timeout |

The same synthetic UAN cannot be linked to a second KANAKKU account. The same account may repeat the demonstration. All results are backend-derived.

## Internal API

All endpoints require the existing bearer session. Base path: `/api/v1/verification/digilocker`.

| Method and path | Body or query | Result |
| --- | --- | --- |
| `POST /initiate` | none | Session ID, state, fixed local authorization path, expiry |
| `POST /mock/send-otp` | `sessionId`, `identityKey` | Masked mobile, countdown and displayed demo OTP |
| `POST /mock/verify-otp` | `sessionId`, `otp` | Authenticated state |
| `POST /mock/consent` | `sessionId`, `state`, `allow` | Denial or single-use code |
| `GET /callback` | `session_id`, `state`, `code` | Verified (Demo) or failure result |
| `GET /status` | none | Latest worker-scoped result, pending or expired state |
| `POST /retry` | none | New session |
| `POST /cancel` | `sessionId` | Cancelled session |

The API uses the application's `{error: {code, message}}` envelope with 400 for bad state/code, 401 for missing sign-in, 404 for another worker's session or a disabled feature, 409 for replay/invalid stage, 410 for expiry, 422 for bad input/OTP and 429 for OTP request or attempt limits. A simulated provider outage produces a persisted failed result. Requests cannot write a verification status directly.

## Database and security

Migration `0022_digilocker_mock.sql` adds worker-scoped sessions and verification results; `0023_digilocker_mock_rls.sql` closes them to Supabase web API roles. The session has a random UUID; state and code are stored as keyed HMACs and expire. The code is single use. OTP is a fixed demo value, displayed only when local mock mode is explicitly enabled; it is never a real login credential. Verification records keep masked UAN, keyed UAN fingerprint, name, occupation, state, consent and verification timestamps, reference and failure reason. No complete UAN, Aadhaar, real access token, government password or document payload is stored. The mock token exists only inside one backend call.

The callback URL is fixed by the application; callers cannot provide an arbitrary redirect URL. The development access logger redacts the callback query, including code and state. Authentication and worker ownership are checked on every endpoint. The unique fingerprint prevents cross-account linking; a PostgreSQL advisory lock serializes concurrent linking attempts. The provider fixture identity check is a **simulation**, not real holder binding. The consent record does not make a synthetic card authentic.

## Tests

From `backend`, with the project's Python environment configured:

```powershell
python -m pytest tests/api/test_digilocker_mock.py -q
python -m ruff check app/api/digilocker.py app/services/digilocker_mock.py tests/api/test_digilocker_mock.py
```

From `mobile`:

```powershell
npm ci
npx tsc --noEmit
npm test -- --runInBand
```

The API tests use the disposable test PostgreSQL database. They cover success, persistence, bad and expired OTP, attempt limits, denied consent, missing/inactive/mismatched documents, simulated outage, duplicate UAN, expired session/code, invalid state, cross-worker access, replay, cancellation, disabled production mode and forbidden status manipulation. Browser or physical-device testing remains a separate acceptance step.

## Future authorized integration

`VerificationProvider` separates the mock document lookup from the workflow. `RealDigiLockerProvider` deliberately has no implementation. Before real use, obtain approved Requester/API Setu access and the current official contract, confirm e-Shram card availability, implement issuer and holder validation under that contract, use an authorized redirect URI and server-side credential storage, add consent/revocation and retention review, and test in the provider's permitted environment. No official endpoint, scope or document ID is assumed here. A real e-Shram credential still does not prove work performed or income received.
