# KANAKKU Stage 1 high-level design

## Current application path

```mermaid
flowchart LR
  W[Worker] --> M[Expo React Native · TypeScript · Expo Router]
  M --> Z[Zustand session + capture state]
  M --> L[Expo SQLite · local capture retry queue]
  M -->|Bearer session + JSON / multipart| A[FastAPI · Pydantic]
  A --> AU[Existing OTP/session authorization]
  A --> D[Python Stage 1 domain services]
  D --> P[(PostgreSQL · psycopg)]
  D --> F[Private filesystem evidence store]
  D --> O[(Transactional Stage 2 outbox)]
  A -->|Rules first| R[Deterministic parser + exact aliases]
  R -->|optional unresolved candidate| Q[Ollama Gemma E4B · loopback]
  Q -. provider-failure fallback .-> Q2[Ollama Qwen 3.5 4B · loopback]
  Q -. optional, disabled by default .-> G[Groq API · external, policy gated]
  C[Customer browser] -->|scoped one-use link| A
  O -. future consumer .-> S2[Stage 2 assessment · not implemented]
```

Existing components: mobile shell/auth/local DB/sync, FastAPI account service, PostgreSQL/private development DB, RapidOCR/file store, legacy activity/insights/passport screens. Stage 1 components: financial claim service/routes, expenses/movements, scoped confirmation links/status, outbox writes, demo marker/seeder and capture screens. Voice UI and local ASR runtime are implemented in source; the actual recording and model inference were not exercised in this verification pass. QR rendering is not verified as available. Stages 2–4 remain partial and the legacy insights/passport are not calculated from the canonical reconciled financial model.

## Target deployment boundary

```mermaid
flowchart TB
  subgraph device[Worker or customer device]
    APP[Expo app + SQLite + SecureStore]
    WEB[Customer HTML page in browser]
  end
  subgraph apphost[Backend host · private application network]
    API[FastAPI modular monolith]
    RULES[Python rules + validation]
    ASR[Faster Whisper · local bounded worker]
  OLLAMA[Ollama Gemma E4B · loopback only]
  OLLAMA2[Ollama Qwen 3.5 4B · failure fallback]
    DB[(PostgreSQL)]
    FILES[Private filesystem/object volume]
    OUTBOX[(PostgreSQL outbox)]
  end
  GROQ[Groq · optional external API]
  APP --> API
  WEB --> API
  API --> RULES
  API --> ASR
  RULES --> OLLAMA
  OLLAMA -. failure fallback .-> OLLAMA2
  OLLAMA -. only if enabled and data permitted .-> GROQ
  API --> DB
  API --> FILES
  DB --> OUTBOX
  OUTBOX -. future idempotent delivery .-> S2[Stage 2 consumer]
```

For physical-device demos the API URL must use a reachable LAN or public hostname. Public customer confirmation links must use that same reachable HTTPS base URL; localhost is not usable on a second phone. Development currently uses local PostgreSQL and private file storage. This diagram is a target boundary, not a claim that cloud deployment is configured.

## Stage handoffs

Stage 1 commits worker claims, provenance and contextual relationships. The outbox is the sole durable junction to a future Stage 2 consumer. Stage 3 should consume Stage 2-reconciled records plus Stage 1 occupation/expense/date context. Stage 4 should receive only consent-scoped profile/passport data, not unrestricted raw audio, customer contacts or documents.
