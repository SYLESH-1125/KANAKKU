# Integrated Stage 1–4 demo

Run from a normal PowerShell terminal in this worktree:

```powershell
Set-Location 'C:\Users\SANJAY S\Downloads\kanakku-integration'
.\start-integration-demo.ps1
```

The script uses the Wi-Fi IPv4 address, backend port 8015, Expo port 8095, and the isolated `backend/var/integration-demo-postgres` database. It applies only pending migrations and idempotently seeds missing demo records. It does not erase rehearsal activity. The reviewer QR origin is the same LAN backend on port 8015. The current rehearsal Wi-Fi address is `10.6.131.62`; use the address printed by the script after any network change. Open `exp://<printed-Wi-Fi-IP>:8095` in Expo Go or `http://<printed-Wi-Fi-IP>:8095` in a browser. The API is `http://<printed-Wi-Fi-IP>:8015`.

## Judge journey

On the welcome screen choose **Explore demo**, then Meena, Arun, Ramesh, Nila or Analysis Demo. The synthetic phone identities are `+919000000001` through `+919000000005` respectively. Use the app's demo sign-in flow; no production credentials are needed.

1. **Home → Add work manually** records work and split payments. **History → saved work** shows the payment split, pending amount, receipt evidence, customer confirmation action and **View TrustGraph**. The customer QR opens the payment-scoped acknowledgment page on another phone connected to the same Wi-Fi. Confirm or dispute there, then allow the worker screen's pending refresh or reopen TrustGraph.
2. **Inbox** shows worker-scoped Stage 2 items. Evidence and customer responses support the same financial event; they do not create another receipt.
3. **Insights** shows dated work, received money, expenses, cash flow, collection opportunities and **Ask KANAKKU**. For Nila choose **View full demo history** to reveal the 24-month monthly chart, repeated seasonal patterns, occupation breakdown, outstanding collections and report preview/PDF.
4. **Explore → Browse opportunities** opens official scheme routes; **Plan a loan** and **Plan savings** show illustrations. **Explore → Prepare passport** opens the Stage 4 period, section, purpose and consent flow. Choose **24 months** for Nila's full history. Preview before generating the reviewer link.
5. Scan the passport QR from a second trusted-LAN device. The reviewer sees only the selected frozen snapshot and can request clarification. On the worker phone use **Explore → Manage access** to answer or decline, inspect access events and revoke. Reviewer data and PDF requests fail after revocation. Possession of the bearer link does not verify reviewer identity; downloaded copies cannot be revoked.
6. Choose **Analysis Demo → History**. Each applicable work row shows a circular documentation assurance score beside Analysis. Tap it to see the three dimension calculations directly after TrustGraph, then expand the 12 checks. History filters and sorting expose low assurance, missing evidence and unresolved contradictions. These demonstration scores describe documentation, not creditworthiness or fraud probability.

## Database and verification

Fresh disposable database migrations 0001–0027 passed. Existing isolated demo database upgraded additively with 0024–0027 after an online backup at `backend/var/integration-backups/before-stage4-20261218-044936.dump`. The backup and database are local runtime artifacts, not committed source.

`backend/scripts/verify_integration_demo.py` checks the persisted baseline totals and Nila's longitudinal series. `backend/scripts/verify_live_stage4.py` exercises a synthetic LAN grant, selected sections, reviewer PDF, clarification, worker answer and revocation, leaving a revoked synthetic grant in Access History. Run it only after the demo backend starts with `KANAKKU_REVIEWER_BASE_URL` set to its printed LAN origin.

The Meena, Arun and Ramesh passports preserve their baseline financial totals. Their optional **Financial analysis** section derives occupation contributions, pending collection actions, platform settlement treatment and missing expense/history caveats from those synthetic records. Preview and PDF label these accounts as synthetic demonstrations. Run `python -m scripts.verify_demo_passports` against the isolated demo database to regenerate and inspect the three PDFs under `backend/var/demo-passports/`. These accounts have one recorded earning month; the report does not invent stability or annual seasonality.

Their persisted business expenses are Meena ₹300, Arun ₹850 and Ramesh ₹400, giving recorded business cash flow ₹4,350, ₹3,850 and ₹1,300 respectively. The isolated seed fills missing dates for only four known synthetic expense claims, with no amount change and no additional claim. Passport and Stage 3 PDF offer **Share PDF** and **Save PDF** actions. On Android, choose a Files or save destination from the native sheet. Reload the app and restart the integration backend to use the latest code; the phone sharing action still needs a physical-device acceptance check.

`python -m scripts.verify_analysis_demo` prints the persisted 12-scenario assessment table. The current synthetic scores are:

| Scenario | Score | P | A | E | Main missing or conflicting checks |
| --- | ---: | ---: | ---: | ---: | --- |
| Supported UPI | 46 | 23/30 | 10/40 | 10/24 | Reused reference, customer response |
| Unsupported cash | 45 | 23/30 | 5/20 | 0/12 | Receipt, customer response |
| Receipt mismatch | 29 | 19/30 | 10/40 | 0/30 | Receipt mismatch, open finding |
| Reused receipt | 46 | 23/30 | 10/40 | 10/24 | Reused evidence |
| Reused reference | 28 | 23/30 | 5/40 | 0/30 | Reused reference, open finding |
| Recurring tuition | 35 | 23/30 | 10/40 | 0/24 | Receipt, customer response |
| Dependent confirmation | 48 | 23/30 | 5/20 | 2/12 | Receipt; confirmation is limited support |
| Bank row and receipt | 51 | 23/30 | 15/40 | 10/24 | Bank row remains unlinked to the claim |
| Dairy quantity/rate mismatch | 31 | 19/30 | 10/40 | 0/24 | Quantity/rate, receipt |
| Platform deduction | 37 | 23/30 | 10/40 | 0/20 | Platform observation |
| Partial settlement | 31 | 19/30 | 10/40 | 0/24 | Receipt, customer response |
| Corrected contradiction | 39 | 19/30 | 5/20 | 0/12 | Earlier dispute retained, latest claim corrected |

P, A and E here are the independent `TRANSACTION_ASSURANCE_V1` plausibility, authenticity and evidence dimensions. Score = rounded 100 × earned / applicable points. Inapplicable checks leave the denominator; unexecuted checks earn zero; coverage appears separately and sparse assessments are withheld. This does not replace Stage 2's `PAE-1` evidence policy. A CSV bank row with no canonical receipt-reference relationship is deliberately not rewarded as corroboration. Reused references are flagged on both affected claims after reassessment; duplicate receipts do not add income. Earlier Stage 2 assessment versions remain visible; earlier numeric scores were not persisted and cannot be reconstructed as historical scores.

The Stage 3 versioned financial intelligence route is `GET /api/v1/stage3/snapshot`, authenticated and worker-scoped. It uses the dated Stage 1 history and Stage 2 schema version 2 financial profile; the latter contains all-time totals and is not added to monthly income. Stage 4 persists a selected projection of this dated snapshot when the worker grants access. Later transactions do not mutate an earlier grant.

The snapshot retains `schema_version: 1` and `snapshot_version: stage3-intelligence-v1`. Its `intelligence.transaction_documentation` addition contains only dated, worker-scoped work IDs, assessment coverage, 12-check weighted scores, dimension totals, missing check labels and findings; it has no customer contacts, raw messages or receipt images. `GET /api/v1/transaction-assessment/work/{work_id}` returns the full `TRANSACTION_ASSURANCE_V1` formula and breakdown. `GET /api/v1/transaction-assessment/work-summaries` provides paginated worker-scoped History summaries. Stage 4 includes documentation in a frozen consent projection only when the worker selects that section.

## WhatsApp routing

The existing restricted Cloudflare ingress receives only the signed webhook and currently forwards it through the local ingress on port 8001 to the **primary** backend on port 8000 and its database. This integration demo runs separately on 8015 with its isolated database. WhatsApp messages received through the live webhook therefore do not appear in this integration demo. Do not change the public tunnel or silently copy worker financial data between databases. The primary agent's pending-draft work is uncommitted in the primary worktree and is not included here; integrate its committed checkpoint later under a coordinated routing change.
