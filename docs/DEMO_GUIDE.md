# KANAKKU Stage 1 → Stage 2 demo

Use synthetic records only. The three seeded workers use normal development OTP sign-in; this is not a production authentication bypass. Run the backend and Expo as described in [RUN.md](../RUN.md). The project Python needs `.venv\Lib\site-packages` **before** `.tools\site-packages` on `PYTHONPATH`.

## Prepare a repeatable rehearsal

The existing `backend/.env` and its PostgreSQL files should stay untouched. To rehearse with an isolated local database, open a new PowerShell terminal and run from `backend`:

```powershell
$root = (Resolve-Path ..).Path
$env:PYTHONPATH = (Resolve-Path '.venv\Lib\site-packages').Path + ';' + (Resolve-Path '.tools\site-packages').Path
$env:HF_HOME = Join-Path $root '.tools\huggingface'
$env:KANAKKU_DATABASE_URL = ''
$env:KANAKKU_LOCAL_DATABASE_DIR = Join-Path (Get-Location) 'var\demo-rehearsal-postgres'
$env:KANAKKU_FILES_DIR = Join-Path (Get-Location) 'var\demo-rehearsal-files'
$env:KANAKKU_DEMO_MODE = 'true'
$env:KANAKKU_ENABLE_WHATSAPP = 'false'
& "$root\.tools\python313\python.exe" -m app.db.migrate
& "$root\.tools\python313\python.exe" -m scripts.seed_stage1_demo
& "$root\.tools\python313\python.exe" -m uvicorn app.main:app --host 0.0.0.0 --port 8002
```

Use the same terminal environment for seed and server. The rehearsal backend uses port 8002 and does not alter the existing port 8000 process, webhook ingress, Cloudflare tunnel or database. In a separate `mobile` terminal, set `$env:EXPO_PUBLIC_API_PORT='8002'` before `npx expo start`. Use port 8000 and the existing backend for the ordinary demo. Re-running the seed is idempotent; it does not duplicate the baseline. To start the *same rehearsal* again, keep the rehearsal paths. `--reset` deletes only tagged synthetic accounts and their attachments and should be used only in this isolated rehearsal database.

Generate the portable watermarked upload files if absent:

```powershell
& "$root\.tools\python313\python.exe" -m scripts.create_demo_assets
```

The files are in `demo_assets/`: `lakshmi-upi-400.png` matches a synthetic ₹400 payment and its reference; `kavitha-mismatch-2100.png` conflicts with a synthetic ₹2,150 claim; `bank-observation.csv` contains one ₹400 observation and one distinct own-account deposit. Transfer an image to the phone before using the phone picker. These files are fictional and must not be presented as real financial documents.

## Sign in and navigate

| Worker | Development phone | Show |
| --- | --- | --- |
| Meena | `+919000000001` | Tailoring and tuition; ₹5,250 work, ₹4,650 reported receipts, ₹600 pending, OCR match and contradiction, household fixture |
| Arun | `+919000000002` | ₹5,000 gross work, ₹300 platform deduction, ₹4,700 reported receipts, ₹850 expenses |
| Ramesh | `+919000000003` | 50 litres × ₹40 cooperative work, ₹1,200 received, ₹800 pending; ₹500 direct sale |

Development OTP is displayed in the app when the private local database is in use. Sign out before changing worker. Server authorization keeps their records separate.

- **Capture and later settlement:** open **Stage 1 work and payment**. Select an income stream and service, review split payment rows, then save. Open **Pending payments** → **Record later payment** for Lakshmi. A live settlement changes the baseline, so perform it in the isolated rehearsal database or use a distinct fictional work record for repeated presentations.
- **History and TrustGraph:** after Stage 1 save, tap **View TrustGraph**. The **Income Inbox** has **View my TrustGraph** and **Inspect affected transaction**. Transaction view has search, occupation, date and pending/settled filters; switch to Worker or Household at the top. Select a node for its source, relationship explanations and limitations. Refresh after a correction or new evidence. The transaction view includes a persisted activity timeline.
- **Matching evidence:** the seed already attaches a matching ₹400 receipt and imports its bank row for Lakshmi. Open her transaction graph to inspect the worker claim, OCR and bank observation as distinct sources linked to one reported movement. Select the ₹400 payment node and tap **Request response about this payment** to create a payment-scoped QR. A customer's reply appears as a fourth, limited assertion linked to the payment identity; it adds no receipt and is not issuer proof. `lakshmi-upi-400.png` and `bank-observation.csv` are portable copies for explaining or rehearsing new captures. Reimporting the same source must not be presented as another receipt.
- **Contradiction and response:** the seed already attaches a conflicting ₹2,100 receipt to Kavitha's ₹2,150 payment. Open its Inbox action, inspect the affected transaction, then use **Attach supporting receipt** or record a written review response. `kavitha-mismatch-2100.png` is the portable image for a separate rehearsal claim. Keeping the declaration does not erase a material contradiction. Refresh the graph to show the new response and reassessment; a proper claim correction requires the separate revision flow.
- **Customer QR:** Stage 1 **Request customer acknowledgment** covers a saved work record. TrustGraph **Request response about this payment** covers one selected payment claim. Scan either QR from another phone on the same reachable network. For Expo web, open the app through the laptop's LAN address or set `EXPO_PUBLIC_API_URL` to the laptop's LAN-reachable backend origin before generating the QR; a `localhost` QR cannot be opened by another phone. The customer page permits confirmation or dispute and stores the answer separately. The anonymous scoped link does not verify payment authenticity. Generate a new link if the previous one was used or expired.
- **Household:** in Meena's TrustGraph choose **Household**. The synthetic assessment states ₹240,000 annual declared income, excludes ₹60,000 internal remittance, shows 40% debt repayment ratio and −₹2,000 residual monthly cash. It does not extrapolate a week of receipts to verified annual earnings.
- **Recurring tuition and repeated confirmations:** two genuine tuition-period claims of equal value remain separate payments. A PostgreSQL regression case confirms that two scoped customer replies from the same worker-entered payer name stay limited assertions. The Worker graph displays an amber *possible same payer* relationship; it neither merges the payers nor calls the pattern fraud.
- **WhatsApp:** sign in to the synthetic worker, open **WhatsApp**, request a link code and send it from the configured test recipient to the test sender. Check that the app says linked. Send a synthetic work statement, review the bot's draft, and explicitly confirm. This live linked journey still needs the team's device acceptance; a generic inbound `Hi` reply alone does not prove it.

The web and API graph views are worker scoped. The assessed payment identity describes one *reported* movement and does not make a lender decision or certify income.

## Five-minute presentation order

1. Meena's two income streams, baseline receipts and ₹600 pending (40 seconds).
2. Capture a distinct Nila alteration for ₹1,000 with ₹400 cash and ₹200 UPI. Review ₹400 pending, then save (70 seconds).
3. Open the saved transaction TrustGraph. Inspect claim → payment identity → source links, limitations and timeline (55 seconds).
4. Show matching synthetic receipt and CSV observation; explain why they add no second receipt (40 seconds).
5. Open Kavitha's contradiction in Inbox, respond and refresh to show reassessment (50 seconds).
6. Show customer QR and Meena's household graph (45 seconds).
7. Switch to Arun's gross/deduction/net structure and Ramesh's quantity/rate and pending settlement (40 seconds).

Use manual entry if AI is unavailable. Do not claim physical phone voice, second-device QR or linked WhatsApp completion until the team actually observes each flow.
