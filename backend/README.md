# KANAKKU server

Python, FastAPI, Pydantic and PostgreSQL.

| Folder | What goes in it |
|---|---|
| `app/api` | Web addresses the app calls. No business rules here |
| `app/core` | Settings, security, error format |
| `app/db` | Database connection and queries |
| `app/schemas` | Shapes of data coming in and going out |
| `app/services` | Business steps, such as recording a transaction |
| `app/ingestion` | One folder per input channel (spec stages 1 to 3) |
| `app/trust` | Duplicates, matching, evidence status (spec stage 5) |
| `app/agents/income` | Income Intelligence Agent |
| `app/agents/readiness` | Financial Readiness Agent and KANAKKU Score |
| `app/agents/schemes` | Scheme Discovery Agent |
| `app/ai` | The only place that talks to Claude |
| `app/sharing` | Passport, lender report, customer page |
| `migrations` | Database changes, in order |
| `sample_data` | Made-up data for Meena. Never real people's data |
| `tests` | Automatic checks |
