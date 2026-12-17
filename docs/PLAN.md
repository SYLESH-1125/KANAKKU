# KANAKKU 2.0: Build Plan

Status: **Phase 0 done and Phase 1 built 2026-12-13. Payment receipt upload added 2026-12-14, moved forward from phases 3 and 4 because it is the most trusted income evidence. New tabs, setup, Home, Activity, Insights and Profile, then guided entry, customer questions, receipts and evidence, built 2026-12-14. Phase 2 (accounts, sync, customer links) built 2026-12-14. All of it is waiting for a check on the phone. Target: complete product in 3 to 4 days.**

| Document | Purpose |
|---|---|
| [SPEC.md](SPEC.md) | The product requirements, exactly as given. This is the master document |
| [UI-SPEC.md](UI-SPEC.md) | Your screen and navigation specification, word for word |
| [UI-PLAN.md](UI-PLAN.md) | What of it is built, and what comes next |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Data, evidence rules, agents, score, database, API |
| [architecture.webp](architecture.webp) | The system diagram |
| This file | What gets built, in which order, with which skills |

## 1. Who uses what

| Who | What they use |
|---|---|
| Worker | React Native mobile app |
| Customer | The worker's phone, or a one-time link that opens one small page |
| Lender or bank | A share link to a read-only report, plus a PDF |
| Field agent (later) | The same app, with a different role |

FastAPI serves the two small pages. There is no separate website and no Next.js.

## 2. Screens

Bottom tabs: **Home · Activity · Add · Insights · Profile**. Screen-by-screen progress is in [UI-PLAN.md](UI-PLAN.md).

| Area | Screens |
|---|---|
| Start | Language, phone sign-in, privacy notice and consent, short profile |
| Home | This month's income and expenses, items to review, quick add |
| Activity | All records, source and evidence filters, SMS-only view, record details, receipt |
| Add | Cash, paste SMS, upload document, voice note, check before saving |
| Acknowledge | Customer confirms or signs on this phone, or gets a link |
| Review | Possible duplicates and disputed records |
| Insights | Trends, working days, repeat customers, seasons, forecast |
| Passport | Score with reasons, preview, share, who has access, stop sharing |
| Profile | Personal details, Passport, schemes, channels, language, app lock, export, delete account |

Large buttons, little text, usable with one hand. Tamil, Hindi and English.

## 3. Technology

| Part | Choice |
|---|---|
| Mobile | Expo SDK 58, React Native, TypeScript, Expo Router |
| On the phone | expo-sqlite, expo-secure-store |
| Server | Python, FastAPI, Pydantic |
| Database | PostgreSQL inside `backend/var` first (no Docker), then Supabase (database, sign-in, files) |
| Reading input | PyMuPDF, PaddleOCR, Whisper, Claude API |
| Analysis | Pandas, NumPy, Statsmodels, PyOD only if simple rules are not enough |

```
D:\Khack
├── .claude\skills    skills (unchanged)
├── references        cloned repos (unchanged, read-only)
├── docs              spec, architecture, plan, diagram
├── mobile            React Native app
│   └── src           app (routes) · screens · components · db · sync · i18n · theme
└── backend           FastAPI server
    ├── app           api · core · db · schemas · services · ingestion · trust · agents · ai · sharing
    ├── migrations
    ├── sample_data
    └── tests
```

## 4. Build order, with skills

At the start of each phase I load its skills and follow them. Each phase ends with something to open on your phone, and
the next one starts only after you have checked it.

| Phase | What you get | Skills used | Done when |
|---|---|---|---|
| **0. Setup** | App on your phone, server and database running, design style chosen | expo-project-structure, expo-router, expo-design-system, ui-ux-pro-max, frontend-design, fastapi | The app opens on your phone and reaches the server |
| **1. Cash record book** | Add income and expenses, **payment receipt upload**, customer acknowledgement on this phone, timeline, record details, receipt | upi-payments, security-and-hardening, expo-sqlite, money-math, ledger-design, expo-animation, vercel-react-native-skills, react-native-testing | Meena's ₹500 order works in flight mode and survives a restart |
| **2. Accounts and sync** | Sign-in, consent, sync, corrections, confirmation link | supabase-postgres-best-practices, migrations, api-and-interface-design, pydantic, expo-data-fetching, api-security, dpdp-privacy | Sending a record twice saves it once, a link works once, one worker cannot see another's data |
| **3. SMS, statements and trust** | Paste SMS, SMS timeline, upload statement, duplicates, matching, review | reconciliation, india-data-validation, upi-payments, security-and-hardening, od-expert if needed | One payment seen in SMS and statement is counted once, and bank credits are not assumed to be income |
| **4. Voice and photos** | Speak an entry, photograph a bill or passbook, follow-up questions | claude-api, pydantic, security-and-hardening | Measured on real Tamil, Hindi and English samples |
| **5. Insights and score** | Income report, seasons, forecast, loans, score with reasons | statsmodels, dataviz, money-math | Too little history gives no forecast, and a cash-only worker can still get a fair score |
| **6. Passport and sharing** | Passport, lender report, PDF, time limit, stop sharing | dpdp-privacy, api-security, rbi-payment-rules | A stopped or expired link shows nothing |
| **Demo point** | **Meena's full story, steps 1 to 13 and 15 of the spec** | break-ui, review-animations | |
| **7. Schemes** | Possible matches, missing documents, steps, official links | claude-api | Every rule is checked against an official source and dated |
| **8. Outside services** | WhatsApp, IVR, automatic SMS, field agents, Account Aggregator | webhook-security, account-aggregator, aadhaar-ekyc, kyc-aml-flows | Each shows its true status: tested, sandbox, mocked or awaiting approval |

Used in every phase: **test-driven-development**, **debugging-and-error-recovery** and **code-review-and-quality**.

### 3 to 4 day schedule

| Day | Phases | End of the day |
|---|---|---|
| 1 | 0 and 1 | Cash record book works offline on your phone |
| 2 | 2 and 3 | Sign-in, sync, SMS and statement matching |
| 3 | 4 and 5 | Voice, photos, income report, forecast, score |
| 4 | 6 and 7, then 8 | Passport, lender report, schemes, outside channels, final checks |

This is tight. If a day slips, cut in this order: IVR, WhatsApp, photos, voice. Cash entry, trust engine, score and
passport are never cut.

**What "complete" can mean in 4 days.** Everything that depends only on us is built and tested. WhatsApp, IVR, automatic SMS
and Account Aggregator depend on other companies' approval, so their logic is built, tested with sample messages and
labelled "Mocked" or "Awaiting approval" until access arrives. The app runs on your phone against this computer. A Play Store
release and a legal review come afterwards.

## 5. Where the spec's outputs are delivered

| Output | Phase |
|---|---|
| A. KANAKKU Score | 5 |
| B. Unified Financial Activity Timeline | 1, grows to 4 |
| C. Income Intelligence Report | 5 |
| D. Seasonal Income Analysis | 5 |
| E. Income Forecast | 5 |
| F. Transaction Trust and Evidence Report | 3 |
| G. Financial Passport | 6 |
| H. Lender-Ready Financial Report | 6 |
| I. Government Scheme Recommendations | 7 |
| J. Worker Dashboard | 1, grows to 6 |

Nothing from the spec is removed. These points are handled in a particular way:

| Requirement | What we do | Why |
|---|---|---|
| Customer acknowledges on Meena's device | Counts as Customer-Corroborated, always shown as "on worker's phone", with less weight in the score | The worker could tap it herself, but customers without phones must still count |
| SMS inbox | Pasted messages first, automatic reading in phase 8 | Android only, and Google must approve it |
| Bank and UPI | Uploaded statements first | Direct access needs a regulated partner |
| WhatsApp and IVR | Last | Business approval and paid providers needed |
| AI agents | Tested code calculates, Claude reads unclear input and explains | The spec asks for transparent calculations |

## 6. What I need from you

| When | What |
|---|---|
| Phase 0 (day 1) | Android phone, Expo Go for SDK 58 from expo.dev/go, same Wi-Fi as this computer. Docker is not needed |
| Phase 3 (day 2) | 10 to 20 bank SMS and one statement, with names and account numbers changed |
| Phase 4 (day 3) | Claude API key, placed in a local settings file and never in chat. Short Tamil and Hindi voice samples |
| Going online | Supabase project, SMS provider |
| Phase 7 (day 4) | Which state to cover first |
| Phase 8 | WhatsApp Business, IVR provider, Expo account or Android Studio |

Until real samples arrive I use made-up data for Meena, clearly marked as sample data.

## 7. Design direction

Proof is shown as a **stitch**, taken from Meena's trade: a loose hand stitch for her own entry, a cross stitch when the
customer agrees, a continuous machine stitch for a digital record, a double seam for a check in person, a torn thread for a
dispute. Each has its own shape and label, so it never depends on colour alone. Fonts are Poppins, Manrope and Inter,
with Mukta for Hindi and Mukta Malar for Tamil. One light theme, for use outdoors.

## 8. Running it

The two servers are in `.claude/launch.json` as `server` (port 8000, this computer only) and `app` (port 8081, Wi-Fi). The phone
uses only port 8081, which passes `/api` calls to the server.

Checks: `npm test` and `npm run typecheck` in `mobile`; `.venv\Scripts\python -m pytest` in `backend`.

Nothing is committed to git without your permission.

## Sources checked

- [Google Play: SMS and call log permissions](https://support.google.com/googleplay/android-developer/answer/10208820?hl=en)
- [Expo: Expo Go version mismatch](https://docs.expo.dev/troubleshooting/expo-go-version-mismatch/)
- Account Aggregator, privacy and Aadhaar points come from the installed skills, not from a legal review
