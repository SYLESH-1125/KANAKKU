# KANAKKU Stage 1 technology stack

This records the approved stack and the implementation observed in this workspace. “Configured” means named in source/dependencies; it does not mean runtime installation or end-to-end validation.

| Layer | Selected technology | Status and integration | Cost/fallback |
|---|---|---|---|
| Mobile | Expo SDK 58, React Native 0.88, TypeScript 6 | Existing app; Expo Router, design system and authentication retained. | No server cost; manual forms remain available. |
| Navigation | Expo Router ~58.1 | Existing filesystem routes. Stage 1 routes are `src/app/stage1.tsx` and `stage1-other.tsx`. | Existing dependency. |
| State | Zustand 5; component state for capture | Existing session/profile stores; Stage 1 draft state is local to capture screens. | No service cost. SQLite queue supports capture retry. |
| Validation | Zod 4 on mobile; Pydantic on API | Existing Zod dependency; Stage 1 backend request contracts in `backend/app/schemas/`. | Deterministic validation is the fallback to AI. |
| Mobile persistence | Expo SQLite ~58.0.19 | Existing DB plus additive `stage1_capture_queue` migration. | On device; API is authoritative after sync. |
| Authentication | Existing FastAPI session and OTP; optional existing Supabase/WhatsApp adapters | Retained. Development OTP test code; production delivery depends on configured provider. Demo fixtures do not bypass OTP. | Existing services; local fallback only in dev. |
| API | FastAPI and Pydantic | Existing modular monolith. Stage 1 routers under `/api/v1/stage1`. | One backend service. |
| Domain/data | Python deterministic services | `app/services/stage1.py`, rules, matching and confirmation modules. | No AI dependency for calculations or manual capture. |
| Database | PostgreSQL | Existing PostgreSQL/private development DB. Additive migrations 0006–0010. | Local development DB; hosted DB costs depend on selected deployment. |
| DB client | psycopg 3 + psycopg_pool | Existing connection and pool conventions retained. | No extra ORM. |
| Monetary values | Integer paise | Request schemas and database bigint fields. | Exact arithmetic; no floating-point balance calculations. |
| Evidence | Existing private filesystem storage | Existing `files_dir`; evidence records and links added to PostgreSQL. | Disk cost scales with evidence retention. |
| OCR | RapidOCR, ONNX Runtime, Pillow, PDFium | Existing document reader remains. Stage 1 evidence can be attached. OCR-to-existing-claim workflow is not complete. | Local inference; manual review fallback. |
| Speech capture UI | `expo-audio` | Not installed in this workspace because package download was blocked. | Manual form is currently available. |
| Speech recognition | Faster Whisper, `large-v3-turbo`, CPU INT8 initial candidate | Dependency is pinned in manifests but not installed here; model not downloaded or benchmarked. | Local after installation; manual transcript fallback. |
| Semantic interpretation | Ollama `qwen3.5:4b` | Adapter is implemented but Ollama/model are absent here. | Local-first; rules/manual fallback. |
| Cloud interpretation | Groq adapter, default `openai/gpt-oss-20b` | Optional and disabled by default; API key is not required to start. | Usage billed/quota-controlled by provider; cloud remains policy-gated. |
| Gemini | Disabled optional setting only | Not a required provider; no Gemini call in Stage 1 pipeline. | No Gemini cost. |
| Matching | Exact aliases, Unicode normalization, RapidFuzz | Deterministic first. RapidFuzz package is pinned but could not be downloaded here; optional import fallback exists. | No vector DB; unresolved fuzzy candidates go to worker review. |
| Background handoff | PostgreSQL transactional outbox | Claim/evidence/customer response transactions insert outbox rows atomically. No independent consumer yet. | Polling/worker can be added within current service; no Kafka. |
| Tests | Pytest, Ruff, Jest, React Native Testing Library | Existing tools. Backend unit and mobile suites run locally. | No external model quotas in ordinary tests. |
| Deployment | Existing FastAPI + Expo development setup | Do not infer cloud production readiness from local development. | A public stable hostname is required for links shared to another phone. |

## Provider configuration

See `backend/.env.example`. Relevant flags include `KANAKKU_ENABLE_RULES`, `KANAKKU_ENABLE_LOCAL_ASR`, `KANAKKU_ENABLE_OLLAMA`, `KANAKKU_ENABLE_GROQ`, `KANAKKU_ENABLE_GEMINI`, `KANAKKU_ENABLE_CLOUD_FOR_REAL_DATA`, and `KANAKKU_DEMO_MODE`. Disabled providers do not need credentials and are not called.

## Consciously deferred

- Vector database: the current service catalogue is small and alias/fuzzy matching is enough to ask the worker when ambiguous.
- Agent frameworks, Kafka and microservices: they add operational load without improving the current vertical slice.
- Production payment/bank integrations: unavailable without authorized partners and credentials.
- Expo audio and local AI models: implementation is blocked by package/runtime downloads; see progress doc.
