# Stage 1 API contracts

All private endpoints require the existing bearer session and enforce the authenticated worker ID in SQL. Request/response schemas use Pydantic with camelCase aliases and reject unknown fields. Amounts are integer paise. See `backend/app/api/stage1.py` and `app/schemas/stage1.py` for exact current contracts.

| Route | Purpose | Writes / behavior |
|---|---|---|
| `GET /api/v1/stage1/occupation-templates` | Read active configurable templates | Read-only. |
| `GET, POST /api/v1/stage1/income-streams` | List/create worker income streams | Create seeds template services in one transaction. |
| `GET, POST /api/v1/stage1/income-streams/{id}/services` | List/add scoped services | Owner-only; optional suggested default rate. |
| `POST /api/v1/stage1/captures/work` | Commit work, payments and allocations | Atomic source observation, financial entities and `financial.claim.committed`; idempotent request ID. |
| `POST /api/v1/stage1/work-events/{id}/payments` | Add later payment to existing work | Does not create work; emits `payment.allocation.proposed`. |
| `GET /api/v1/stage1/receivables` | Derived open/incomplete work obligations | Owner-only; uses actual allocations. |
| `POST /api/v1/stage1/captures/expense` | Capture business expense | Separate expense table and claim outbox event; request-idempotent. |
| `POST /api/v1/stage1/captures/movement` | Capture non-income movement | Separate movement table and claim outbox event; request-idempotent. |
| `POST /api/v1/stage1/interpret/text` | Create candidate interpretation | No financial write; rules first, optional local/cloud adapter, validates response. |
| `POST /api/v1/stage1/voice/transcribe` | Transcribe bounded audio | Requires installed Faster Whisper; currently returns a safe unavailable error if absent. |
| `POST /api/v1/stage1/evidence` | Attach image/PDF to scoped claim | Content-checked, private storage, idempotent link, atomic evidence outbox. |
| `POST /api/v1/stage1/imports/csv` | Import a bounded CSV as historical source observations | Maximum 2 MB / 500 rows; validates UTF-8, positive INR amount, optional ISO date and direction; rows remain `UNCLASSIFIED` / `NEEDS_REVIEW`, never become income automatically; worker-scoped and idempotent by `client_request_id`; atomically writes observations and outbox events. |
| `POST /api/v1/stage1/work-events/{id}/confirmation-links` | Create scoped expiring customer URL | Stores token hash; worker owner enforced; 3-day expiry and per-worker rate limit. |
| `GET /api/v1/stage1/work-events/{id}/confirmation-status` | Read latest customer response state | Owner-only. |
| `GET, POST /c/claim/{token}` | Public scoped customer page and response | One-use unguessable bearer token; stores a separate response and outbox event. |
| `GET /api/v1/account` | Existing account status | Includes server-controlled `demoSynthetic` marker for synthetic-data labeling. |

## Error behavior

Existing error middleware returns `{error:{code,message,details?}}`; validation reports field names without echoing submitted private text. Ownership failures return not-found where appropriate. Idempotency conflicts return 409. Overpayment review returns 409; invalid allocations return 422. Public acknowledgment tokens return 410 after expiry/use/version invalidation. AI failures return a rules candidate and fallback reason rather than preventing manual capture.

## Boundaries

- Interpretation is not persistence. The worker reviews and commits through a domain endpoint.
- UI preview arithmetic is helpful feedback; server validation/calculation is authoritative.
- The customer page displays only the specific work claim and does not overwrite worker data.
- Acknowledgment is a supporting declaration, not proof of payment or a Stage 2 trust result.
- OCR-to-existing-claim matching is not implemented. CSV upload and durable source-observation intake are implemented; mobile upload/review UI and worker classification into claims are still missing.
