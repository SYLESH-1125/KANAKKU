# Stage 3 integration handover

Branch: `feature/stage3-intelligence`. Stage 1, Stage 2, authentication and AI provider code are unchanged. The only shared backend integration is router registration in `app/main.py`; the only shared mobile integration is the signed-in Insights branch.

## Contracts

- `GET /api/v1/stage3/intelligence?start=YYYY-MM-DD&end=YYYY-MM-DD`: worker-scoped, version 1 dated snapshot. Both dates inclusive. Default current month. Maximum three years.
- `POST /api/v1/stage3/ask`: `{question,start?,end?}`. Deterministic, read-only answer and supporting work IDs. No LLM generated amounts.
- `GET /api/v1/stage3/report`: versioned export envelope with snapshot version `stage3-intelligence-v1`; customer private information excluded.

Stage 3 reads Stage 1 dated history and payment details and Stage 2 financial profile version 2. Stage 2 totals are all-time context and never added to dated totals. Work value is separate from cash receipts. Payment allocations are counted by payment date, while work and expenses use activity dates. Money movements are excluded from earned income. Missing months are not zero. Variability requires three full recorded earning months. Seasonality is withheld until comparable multi-year history is available. Outstanding is worker-reported and explicit due dates determine overdue status. All amounts are paise.

## Demo

`backend/scripts/stage3_synthetic_history.py` creates an isolated 24-month JSON fixture when run. It has multiple occupations, seasonality, deductions, partial settlements, expenses and two unrecorded months. It does not touch the database or existing demo workers. It can be passed to the pure `analyze` function with an explicit synthetic Stage 2 profile.

## Verification and limitations

TypeScript transpilation of new mobile files passed. Full typecheck needs `mobile/node_modules` in this worktree. Offline npm install failed because the shared npm cache denied access. Python compile and pytest need an accessible interpreter; the original virtual environment points to a Python executable denied in this sandbox. PostgreSQL/API verification was not run to avoid touching the other session's database or services.

The report uses Expo Print for browser printing or native PDF sharing. It contains financial summary, monthly receipts, occupation totals, evidence limitations and missing information; optional sections and occupation-specific advanced ratios remain for later work. Ask KANAKKU uses a deterministic answer adapter; existing Gemma/Qwen integration is not yet connected. This avoids unsupported numeric claims. The seasonal analyzer currently explains insufficient history rather than issuing a seasonal claim. The Insights UI offers day, week, month and custom date periods and links pending work to record details.

## Integration

Keep the Stage 3 router registration and signed-in Insights component when merging. Confirm that the final Stage 1 payment detail status values and Stage 2 profile version remain compatible. Run backend unit and API tests against a disposable PostgreSQL database, then mobile typecheck/lint with dependencies installed. No database migration is required.
