# KANAKKU 2.0: Architecture and Data Design

> **Status note (2026-12-17):** This document is an older product-wide proposal and is not an implementation status report. It describes some future Stage 2–4 capabilities and an earlier Claude-centered option that are not current runtime facts. For the approved Stage 1 stack, implemented flows and blockers, see [STAGE_1_IMPLEMENTATION.md](STAGE_1_IMPLEMENTATION.md), [TECH_STACK.md](TECH_STACK.md), [SYSTEM_DESIGN_HLD.md](SYSTEM_DESIGN_HLD.md), and [STAGE_1_PROGRESS.md](STAGE_1_PROGRESS.md). The Stage 1 claim model and outbox are authoritative for current engineering work.

The product requirements are in [SPEC.md](SPEC.md), which is the master document. This file says how we meet them.
The build order is in [PLAN.md](PLAN.md). Status: phases 0 and 1 are built.

## 1. The whole system

```mermaid
flowchart TD
  W([Worker]) --> APP[React Native app<br/>works offline]
  APP <-->|sync| API[FastAPI server]
  WA[WhatsApp] & IVR[Phone calls] -->|signed webhooks| API
  API --> SRC[Original inputs<br/>kept unchanged]
  SRC --> EX[Extraction<br/>OCR, speech, SMS, text]
  EX --> OK{Clear?}
  OK -->|no| ASK[Ask the worker] --> EX
  OK -->|yes| TX[Transactions]
  TX --> TR[Trust and evidence engine]
  TR --> TL[Unified timeline]
  TL --> INC[Income Intelligence Agent]
  INC --> RD[Financial Readiness Agent<br/>KANAKKU Score]
  RD --> PP[Financial Passport]
  PP --> SCH[Scheme Discovery Agent]
  PP -->|worker consent| LR([Lender-ready report])
  C([Customer]) -->|on worker's phone, or one-time link| API
```

| Part | Does | Must not |
|---|---|---|
| Mobile app | Screens, offline storage, sync | Hold secret keys, decide evidence status |
| FastAPI server | Sign-in checks, rules, extraction, engines, sharing pages | Put business rules inside API routes |
| PostgreSQL / Supabase | Data, access rules per worker, private files | Be reached directly by the phone |
| Claude API | Read unclear text, write simple explanations | Set an amount without confirmation, evidence status, score or eligibility |

The phone talks only to FastAPI. Row Level Security stays on as a second lock behind it.

## 2. Input channels

Every channel ends in the same two things: one unchanged **source item** and one or more **transactions**.

| Channel | First version | Later | Limits to know |
|---|---|---|---|
| Cash form | Full offline form, acknowledgement, receipt | | None |
| Payment receipts | **Built.** UPI or bank screenshot or PDF, read on our own server without a paid service, then checked by the worker | Check the payee name against the worker | Screenshots can be edited. Reading needs internet |
| Documents | PDF statements, photos of bills and passbooks | Loan documents | Photo reading needs the worker's check |
| Voice | Recording in the app, speech-to-text, follow-up questions | More languages | Accuracy must be measured per language |
| SMS | Worker pastes chosen messages; own SMS timeline | Automatic reading on Android | Needs Google's approval. iPhone apps cannot read the SMS inbox |
| Bank / UPI | Uploaded statements and CSV files | Account Aggregator through a regulated partner | No direct Google Pay history access exists for us |
| WhatsApp | Conversation logic tested with sample messages | Official Business Platform | Needs Meta business approval |
| IVR | Menu logic tested with sample calls | Real phone number | Needs a paid provider |

## 3. Life of a transaction

1. **Received.** The original is stored unchanged with a fingerprint. The same file or message sent twice stops here.
2. **Extracted.** The reading is stored separately from the original, with a confidence for each field.
3. **Confirmed.** Anything unclear is asked back. Voice, photo and free-text entries always need the worker's confirmation.
4. **Recorded.** Saved with a KNK number. From here on it is never edited; corrections add a new version.
5. **Matched.** Compared with existing records (section 5).
6. **Classified.** The evidence status is worked out (section 4).
7. **Categorised.** Is it work income, a loan, a transfer, an expense? This is separate from evidence.
8. **Counted or held out.** Only then can it reach income totals.

### Evidence and income are two different questions

A bank record proves that money moved. It does not prove the money was earned. So every transaction has both:

| Question | Field | Values |
|---|---|---|
| How well is it proven? | `evidence_status` | Section 4 |
| What was it for? | `category` | `WORK_INCOME` `OTHER_INCOME` `LOAN_RECEIVED` `LOAN_REPAYMENT` `OWN_TRANSFER` `PERSONAL_TRANSFER` `REIMBURSEMENT` `BUSINESS_EXPENSE` `HOUSEHOLD_EXPENSE` `UNCLASSIFIED` |

Bank, UPI and SMS credits start as `UNCLASSIFIED` and count as income only after the worker says so or they match a
work entry. Only `WORK_INCOME` is earned income. `OTHER_INCOME` is shown on its own line.

## 4. Evidence classification

Checked in this order. The first one that fits becomes the main label, and every piece of evidence stays visible.

| Order | Status | Given when |
|---|---|---|
| 1 | `DISPUTED` | Evidence conflicts: the customer disagrees, or the same bank reference shows a different amount |
| 2 | `INSUFFICIENT_EVIDENCE` | Amount, date or direction is missing or unclear |
| 3 | `DIGITALLY_RECORDED` | A bank, UPI or SMS record of it exists |
| 4 | `FIELD_CORROBORATED` | A field agent recorded an independent check |
| 5 | `CUSTOMER_CORROBORATED` | The customer acknowledged the amount, work and date |
| 6 | `WORKER_DECLARED` | Only the worker reported it |
| | `MODEL_ESTIMATED` | Only for forecasts and estimates. The database refuses it on a transaction |

The label alone hides real differences, so the **method** is always shown and affects the score:

| Status | Stronger | Weaker |
|---|---|---|
| Digitally recorded | Bank statement file | Receipt screenshot or SMS text added by the worker, which could be edited |
| Customer corroborated | Confirmed from the customer's own phone | Signed or tapped on the worker's phone |

An uploaded file can also be altered, so the report says "uploaded by worker", never "verified by bank".

**The customer answers four questions:** is the work completed, is this the agreed amount, have you paid, and how much.
`CUSTOMER_CORROBORATED` needs three yeses and the same amount as the record. Anything else is `DISPUTED`. Each answer is
kept and shown on the evidence screen.

**Payment receipts** give `DIGITALLY_RECORDED` only when the receipt shows success, a bank reference (UTR), and the same
amount and date as the record, and the record is not marked as cash. Otherwise the file is kept but adds no strength.

- Failed, reversed and pending payments are refused.
- One file, or one bank reference, can support one record only.
- If a typed record has the same amount and date, the worker is asked whether it is the same payment.
- The kind of money is never filled in. The worker must say it was earned from work.
- A "Paid to" receipt may be a customer's screenshot, so the worker is asked whose money it was.
- The server reads the file in memory and keeps nothing. The original stays on the phone.

**Every classification stores its explanation:** what evidence exists, where it came from, what was compared, what matched,
what conflicted, which rule decided it, and the rule version.

**Receipts** say "Recorded by the worker in KANAKKU" and show the acknowledgement method. They never say "payment verified".

**When details change after the customer answered:**

- A yes covers only the amount, date, work, payment method and customer name they saw. If one of these is corrected, the
  record goes back to `WORKER_DECLARED` and says why.
- A no stays `DISPUTED`, even after a correction, until the customer says yes. Disputed money is not counted as income.
- Changing only the category does not affect the customer's answer.

## 5. Trust engine

| Check | How it works |
|---|---|
| Exact duplicate | Same file, message or sync key |
| Approximate duplicate | Same amount and direction, close dates, similar name or description |
| Cross-source match | Bank reference first, then amount, date and payment method |
| Consistency | Impossible dates, unusual amounts, statement balances that do not add up |
| Repeated patterns | Same amounts repeated in an unnatural way |
| Circular money | Money out and back with the same person, only when both sides are visible |
| Contradiction | Same transaction, different facts: becomes `DISPUTED` |

| Result | Action |
|---|---|
| Certain match | Linked. One transaction with two sources, counted once |
| Possible match | Kept, **held out of income**, and the worker is asked |
| No match | A separate transaction |

Matches are one-to-one and can be undone. Nothing is deleted. A cash entry never matches a bank credit automatically.
Unusual patterns are raised as questions, not accusations.

## 6. The three agents

Each agent runs in a fixed order after records change. Calculation is ordinary tested code. Claude only explains the result.

| Agent | Reads | Produces |
|---|---|---|
| Income Intelligence | Counted transactions | Daily to yearly income, average value, working days, stability, gaps, repeat customers, seasonality, forecast range |
| Financial Readiness | Income results, evidence, expenses, loans, profile | KANAKKU Score, reasons, missing information |
| Scheme Discovery | Occupation, location, income, registrations, documents | Possible matches, criteria, missing documents, steps, official link, last-checked date |

**Income is always shown in separate parts:** declared, corroborated (customer or field), digitally recorded, and estimated.
The first three add up to the total. Estimated is never added.

| History available | What the app says |
|---|---|
| Under 3 months | Totals only, no forecast |
| 3 to 5 months | Simple average with a wide range, marked low confidence |
| 6 to 11 months | Trend and range, no seasonal claim |
| 12 months or more | Early seasonal pattern. Two years are needed before calling it reliable |

These limits are starting choices to be tested with sample data.

### KANAKKU Score (version 1)

Built in `mobile/src/money-facts` as plain tested functions, with the forecast beside it. They run on the phone, so they
work without internet. Anything shared with a bank later must be calculated again on the server. Not built yet: giving
less weight to a customer who agreed on the worker's own phone. Score history (`score_runs`) and money to collect (`dues`,
`due_payments`) are only in the phone's database and are not synced.

| Part | Points | Looks at |
|---|---|---|
| Income reliability | 15 | How regularly work income arrives |
| Income stability | 15 | Size of ups and downs, after allowing for seasons |
| Evidence quality | 20 | Share of income that has support, and how strong |
| Transaction integrity | 15 | Open duplicates, disputes, unexplained patterns |
| Expense patterns | 10 | Income compared with recorded expenses |
| Existing liabilities | 10 | Loans reported or found |
| Repayment capacity | 10 | What is normally left each month |
| Profile completeness | 5 | Needed details filled in |

- A part without enough data is **not assessed** and listed as missing. It is not scored zero.
- The score always shows how many of the 100 points could be assessed. Below 60, no headline number is shown.
- Cash work acknowledged by customers can earn evidence points. Lack of a bank account is never a penalty by itself.
- Every run is saved with its inputs, reasons and formula version, so history never changes.
- The app calls it a readiness indicator. It is not a credit bureau score or a loan promise.

## 7. Database

PostgreSQL. Amounts are whole paise (`bigint`). Every table carrying worker data has `worker_id`, an index on it, and Row
Level Security.

| Table | Main fields |
|---|---|
| `workers` | id, auth_user_id, name, phone, occupation, district, state, language, registrations |
| `consents` | worker_id, purpose, notice_version, language, channel, given_at, withdrawn_at |
| `source_items` | worker_id, channel, content_hash, file_path, raw_text, received_at. Unique on worker + hash |
| `extractions` | source_item_id, method, model_version, fields, confidence, confirmed_at |
| `customers` | worker_id, display_name, phone (optional) |
| `transactions` | id, public_id (KNK number), worker_id, direction, source, recorded_at, received_at, currency |
| `transaction_versions` | transaction_id, version, amount_paise, occurred_on, description, payment_method, category, customer_name, customer_phone, customer_id, work_type, ordered_on, completed_on, repeat_customer, part_payment, notes, cancelled, reason, created_at |
| `transaction_sources` | transaction_id, source_item_id, bank_reference, matched_by, match_reasons, unlinked_at |
| `evidence` | transaction_id, kind, method, outcome, details, created_at |
| `evidence_decisions` | transaction_id, status, explanation, rule_version, created_at |
| `acknowledgements` | transaction_id, version, method, token_hash, signature, language, outcome, work_done, amount_right, paid, paid_paise, expires_at, answered_at |
| `reviews` | worker_id, kind, transaction_ids, question, answer, resolved_at |
| `liabilities` | worker_id, lender_type, outstanding_paise, monthly_payment_paise, source_item_id |
| `income_reports` | worker_id, period, declared, corroborated, digital, estimates, assumptions |
| `score_runs` | worker_id, score, assessed_points, parts, reasons, formula_version |
| `passports` | worker_id, snapshot, created_at |
| `shares` | passport_id, recipient_name, purpose, token_hash, expires_at, revoked_at |
| `share_views` | share_id, viewed_at |
| `schemes` | name, level, state, rules, documents, steps, official_url, last_verified_on |
| `scheme_matches` | worker_id, scheme_id, result, missing_documents |
| `audit_log` | actor, action, target, created_at |

- The work date can be corrected, so it belongs to the version. The customer's name is also kept there, as the receipt showed it.
- A mistaken record is marked `cancelled` by a new version. It stays visible and can be counted again.
- Sources, versions, evidence, decisions and score runs are **add-only** for the server's normal database role.
- The current status is always the newest decision, so it can be rebuilt and explained.
- Erasing an account is a separate, logged process that removes the worker's data and files.
- KANAKKU records money but never holds it, so this is an add-only record book rather than a double-entry bank ledger.

## 8. Offline and sync

Built in `mobile/src/sync` and `backend/app/services/sync.py`.

1. The phone saves the record first, with its own unique ID and KNK number, then shows success. An account is optional.
2. The phone's database puts every change in an `outbox` itself (triggers), so no screen can forget to.
3. `POST /sync` sends up to 20 whole records with their history, and returns every record changed since the phone's last
   cursor. Sending the same thing twice adds nothing.
4. Both sides are add-only, so merging only adds. If two phones corrected the same record, both corrections are kept, the
   second one with the next number, and customer answers move with the version they belong to.
5. A record changed while it was being sent stays in the outbox and is sent again.
6. The server locks one worker at a time, so change numbers are never seen out of order.
7. The server recalculates whether a customer agreed. It ignores any "answered by link" a phone claims: only the server
   makes those.
8. One receipt or bank reference supports one record. If a second phone used the same one, its record is kept without it.
9. Photos are sent separately, only when a saved record names them and the contents match their fingerprint.
10. Sync runs when the app opens, returns to the front, or changes screen. Open screens update by themselves.
11. The evidence status is worked out on the phone from the same merged facts. The server will decide it once SMS and
    statements exist (phase 3).

**Accounts on a phone:** records of two accounts are never mixed. Logging out works only after everything is backed up, and
then empties the phone. Deleting the account erases the server's copy at once and leaves the phone's records.

## 9. API between the app and FastAPI

Base path `/api/v1`. Amounts are whole paise.
Errors always look like `{"error": {"code", "message", "details"}}`. Another worker's record returns 404.

| Endpoint | Purpose | Phase |
|---|---|---|
| `GET /health` | Is the server up | 0 |
| `POST /auth/code`, `POST /auth/verify`, `POST /auth/logout` | Sign in with a code. **Built** | 2 |
| `GET·DELETE /account` | Account, erase everything. **Built**. Export comes later | 2 |
| `POST /sync` | Send and receive records and profile. **Built** | 2 |
| `PUT·GET /files/{fingerprint}` | Photos of receipts and bills. **Built** | 2 |
| `POST /receipts/read` | Read one payment screenshot or PDF. Nothing is stored. It needs no account, so it must be rate limited before going public | 1 |
| `POST /records/{id}/link` | Make a customer link. **Built** | 2 |
| `GET·POST /c/{token}` (no `/api/v1`) | The customer's page, works once. **Built** | 2 |
| `POST /ingestions/{sms,documents,voice}` | Send an input | 3, 4 |
| `GET /ingestions/{id}`, `POST /ingestions/{id}/confirm` | Check and confirm the reading | 3, 4 |
| `GET /reviews`, `POST /reviews/{id}/answer` | Possible duplicates and disputes | 3 |
| `GET /insights/income`, `/insights/forecast` | Income results | 5 |
| `GET·POST /liabilities` | Existing loans | 5 |
| `GET /score`, `GET /score/history` | Score and reasons | 5 |
| `POST /passports`, `POST /passports/{id}/shares` | Create and share | 6 |
| `GET /shares`, `DELETE /shares/{id}` | Who has access, stop it | 6 |
| `GET /shared/{token}` | Lender's read-only report and PDF | 6 |
| `GET /schemes/matches` | Scheme results | 7 |
| `POST /webhooks/whatsapp`, `POST /webhooks/ivr` | Outside channels, signature checked | 8 |

## 10. Security and privacy

**Accounts (built).** Codes are 6 digits, live 5 minutes and allow 5 tries; 30 seconds between codes, 5 an hour for a
number, 30 an hour for one network address. Codes are kept as keyed hashes and session tokens as hashes. Sessions last 90
days from last use. The phone keeps its token in secure storage. Consent is recorded with the notice version, and accounts
are for adults only. Every query includes the worker, and another worker's data answers 404.

**No SMS service is connected.** In development the code is returned to the app and labelled as a test. With a real
database the server refuses to send codes at all until a service is added.

**Customer links (built).** 192-bit random, stored hashed, valid 3 days, answered once, ended by any change to the record
or by a newer link. Opening a link changes nothing, because messaging apps open links for previews. The page has no scripts
or cookies and shows one record.

**Before real users:** an SMS provider, HTTPS, rate limits on receipt reading, encrypted disk or Supabase storage for
photos, a privacy contact and complaint route, and legal advice on keeping logs for a year against erasing at once.


- Secrets stay on the server. The phone keeps only its session, in secure storage.
- The worker can lock the app with the phone's own fingerprint or face unlock. KANAKKU never receives that data.
- No customer fingerprint or face data is collected. A signature image is personal data and kept in private storage.
- Links use long random codes. Only a fingerprint of the code is stored, they expire, and they can be stopped.
- The customer page shows only that one transaction, never the worker's history.
- Documents and messages are treated as untrusted. Instructions hidden inside them are ignored.
- Sending text to Claude requires the worker's consent. Account numbers are masked first.
- Full Aadhaar numbers are not collected.

## 11. Integration status

The app must always show this honestly, using the labels in the spec.

| Integration | Status today |
|---|---|
| Supabase, Claude API, SMS code sender | Awaiting credentials |
| WhatsApp, IVR, Account Aggregator, Google SMS permission | Awaiting credentials or approval |
| OCR, speech-to-text | Not built yet. They run on our server, so no account is needed |
