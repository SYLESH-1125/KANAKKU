# Stage 4 handoff

Branch: `feature/stage4-access`. Stage 4 uses the integrated Stage 1–3 checkpoint `73357a6`. No merge or push.

## Integration

Cherry-pick the Stage 4 commits in order after `73357a6`, or merge this branch into the integration worktree after reviewing overlaps. Shared files changed: `backend/app/main.py`, `backend/app/core/logs.py`, `backend/app/services/stage3_report.py`, `mobile/src/screens/explore.tsx`, `mobile/src/api/stage4.ts`, and the `mobile/src/app` routes. New migrations are `0024_stage4_grants.sql` through `0027_stage4_database_security.sql`. Run `python -m app.db.migrate` with the final backend `PYTHONPATH` before starting a non-development deployment. Include ReportLab 4.4.9, already required by Stage 3.

The passport reads the actual Stage 3 dated snapshot through `stage3.snapshot` and its version 1 report projection. It does not add Stage 2 all-time totals to dated totals. The report labels receipts as worker-reported and leaves payment identity reconciliation separate from independent verification. PDF rendering reuses Stage 3 `render_pdf`.

## Two-device demonstration

1. Run the backend on a LAN-reachable address and the Expo app on port 8094. The backend must be reachable by both devices using the same host that the worker app calls. Check ports 8014 and 8094 before starting. Keep other worktrees and their services untouched.
2. On phone A, sign in as the worker. Open **Explore → Prepare passport**. Choose reporting period and sections, preview the exact rows, set purpose, synthetic recipient and expiry, then check explicit consent and generate access.
3. Share the QR or link. On phone B or a laptop, open it. The standalone reviewer page shows only the stored projection and permits a clarification request. The recipient label is worker-entered synthetic demonstration data; possession of the bearer link does not verify an institution's identity.
4. On phone A, open **Explore → Manage access** and refresh reviewer questions. Respond or decline. On phone B, refresh to see the response. On phone A revoke access. A refresh on phone B then removes protected content. Revocation cannot retrieve an already downloaded document.
5. Open **Explore → Browse opportunities** to view cautious matches, official routes and worker-marked preparation. Open **Explore → Financial planning** for loan or savings illustrations.

Access references are random opaque bearer tokens; only SHA-256 digests are stored. The snapshot is persisted at grant creation, so later records cannot appear through an old grant. Reviewer API and PDF calls check expiry, revocation, scope and household authorization again. Access events are worker-visible. Reviewer responses cannot edit financial records. No customer contact data, recordings, messages or receipt images appear in the report projection. The QR encodes only the bearer URL. The reviewer route and data use no-store and no-referrer headers; access logging redacts the token path.

## Program sources

Catalog wording was checked on 18 December 2026. Each entry links to its official page. The catalog is educational, and the application presents `Official verification required` where key conditions are unavailable.

- PM Vishwakarma: [Ministry of MSME scheme booklet](https://my.msme.gov.in/files/assets/pdf/v2.0%20-2025-%20Scheme%20booklet%20Eng-14.02.2025.pdf) and [official portal](https://pmvishwakarma.gov.in/). Tailor is among the specified trades; further conditions require official verification.
- PM SVANidhi: [official portal](https://pmsvanidhi.mohua.gov.in/). Current local documentation and terms require official verification.
- MUDRA: [Department of Financial Services](https://www.financialservices.gov.in/pradhan-mantri-mudra-yojana-pmmy). The lender determines eligibility and terms.
- APY, PMJJBY, PMSBY: [APY official document](https://jansuraksha.gov.in/Files/APY/ENGLISH/APY.pdf), [PMJJBY rules](https://jansuraksha.gov.in/Files/PMJJBY/ENGLISH/Rules.pdf), [PMSBY rules](https://jansuraksha.gov.in/Files/PMSBY/English/Rules.pdf). Age mismatches are shown only when age is worker-provided.
- Tamil Nadu worker welfare: [official welfare boards portal](https://tnuwwb.tn.gov.in/). Board membership and assistance require official verification.

## Limitations

The reviewer flow uses a bearer link for the hackathon demonstration, with no independently verified institutional login or recipient binding. Household content is available only when Stage 2 authorization currently exists, and the Stage 3 projection currently reports household assessment availability rather than detailed member data. Loan and savings outputs are illustrations; no live offer, approval, market return, application submission or external status is represented. Preparation progress is explicitly worker-entered.
