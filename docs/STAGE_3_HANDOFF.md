# Stage 3 integration handover

Branch: `feature/stage3-intelligence`. No merge or push was done. The original worktree, services and demonstration database were not changed.

## API and Stage 4 bridge

All routes require the existing worker bearer token. Dates are inclusive. Default period is the current month; maximum is three years.

| Route | Contract |
| --- | --- |
| `GET /api/v1/stage3/intelligence?start=YYYY-MM-DD&end=YYYY-MM-DD` | Version 1 dated intelligence snapshot; integer paise, worker scoped. |
| `GET /api/v1/stage3/snapshot?start=...&end=...` | Versioned Stage 4 bridge: `schema_version: 1`, `snapshot_version: stage3-intelligence-v1`, `access_scope: WORKER_SELF_ONLY`, `intelligence`. |
| `POST /api/v1/stage3/ask` | `{question,start?,end?,use_ai?}` returns a deterministic answer, supporting work IDs and limits; optional bounded local model wording. |
| `GET /api/v1/stage3/report/preview` | `sections` comma list, `include_household` boolean; private report projection. |
| `GET /api/v1/stage3/report/pdf` | Same query; `application/pdf`, attachment, no-store. |

The snapshot includes reporting period, work value, dated receipts, business and personal expenses, cash flow, monthly series, stability, seasonality, occupations, payment methods, outstanding work, evidence limits, discrepancies, readiness and authorized household reference. Stage 2 profile version 2 supplies all-time reconciliation context only. No profile totals are added to dated figures. No customer phone, transcript, message or receipt image is in the report projection. Stage 4 should consume `/stage3/snapshot` and honor `schema_version` and `access_scope`; do not interpret receipts as independently verified income.

Stage 3 reads all Stage 1 history rows; the current endpoint is not paginated. Work uses work date, receipt allocations use effective payment date, expenses use payment date. Undated payments are excluded from dated receipts with a visible limitation. Only reported received work or other income allocations count as cash receipts. Loans, transfers, reimbursements, platform gross/deduction claims, evidence observations and money movements do not count as income. Platform deductions are a distinct metric and are not subtracted again from already net receipts. Unknown months are not zero. Seasonality requires two years with at least eight recorded earning months each and repeated relative direction.

## Demonstration and verification

`backend/scripts/stage3_synthetic_history.py` builds the separate 24-month fixture. `tests/api/test_stage3_longitudinal.py` persisted 66 work captures, expenses and internal transfers in the disposable test PostgreSQL database, then called the authenticated Stage 3 API. Two months are deliberately unrecorded. The fixture is separate from Meena, Arun and Ramesh. Reseeding a capture was idempotent.

Persisted result: work value ₹1,10,480; received ₹99,999; pending ₹8,721; business expenses ₹11,811; personal expenses ₹6,162; net business cash flow ₹88,188; platform deductions ₹1,760. Payment methods: UPI ₹40,581, cash ₹36,350, bank ₹23,068. The analyzer found repeated high receipts in April, October and November, and repeated low receipts in August across 2025 and 2026. January also met the threshold. The two unrecorded months were excluded.

The authenticated deterministic assistant answered “Who owes me money?” with: “Recorded pending payments: ₹8,721.00 across 38 work records.” Its response included supporting work IDs.

The actual synthetic PDF is `demo_assets/stage3-synthetic-report.pdf` (four pages). Text extraction and first-page visual inspection passed. The rupee glyph rendered; Tamil worker-name text survived extraction, while Tamil shaping was not visually checked.

The full backend suite passed 282 tests. Focused Stage 3 unit/API/PostgreSQL tests passed 7 tests. Full mobile TypeScript typecheck and ESLint passed; Jest passed 261 tests in 33 suites; Expo web export succeeded. A junction in `mobile/node_modules` points to the primary dependency directory; do not install through it. The backend uses the known Python at primary `.tools/python313/python.exe`, with Stage 3 backend first on `PYTHONPATH`, followed by Stage 3 `.tools/stage3-report`, primary backend `.venv/Lib/site-packages`, and primary `.tools/voice-site`. ReportLab 4.4.9 is declared in backend requirements. No model download was done.

## Integration and remaining limits

Shared overlap is limited to `backend/app/main.py`, `mobile/src/screens/insights/index.tsx`, plus mobile lint setup (`mobile/eslint.config.js`, `mobile/jest.setup.js`). Keep Stage 3 router registration and signed-in Insights branch when integrating with the latest Stage 1/2 branch. No migration is needed. Install ReportLab in the final backend runtime. Keep Stage 3 source before primary source on any verification `PYTHONPATH`.

The local model wording adapter is available behind `use_ai`; it rejects generated numeric claims and falls back to deterministic text. Live Ollama inference was not exercised while the primary agent was working. The Insights mobile journey was typechecked and web-exported, but a signed-in screen was not visually inspected at phone and desktop widths. Native PDF uses Expo Print from the private server projection; web downloads the backend PDF. Historical comparison is descriptive, not a forecast or lender decision.
