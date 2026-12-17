# Judge demo guide (current verified build)

This is a truthful walkthrough of the functionality that currently runs. The mobile local voice recorder, QR rendering, and three pre-seeded server demo profiles are not ready yet. Use the manual claim flow below as the reliable live path; do not describe a reported claim as verified income.

## Before the presentation

1. In the private local development backend `.env`, set `KANAKKU_DEMO_MODE=true`; keep `KANAKKU_DATABASE_URL` blank so the seeder only targets its private development database.
2. From `backend`, seed once with the workspace Python:

   ```powershell
   $env:PYTHONPATH = (Resolve-Path .venv\Lib\site-packages).Path
   $env:KANAKKU_DEMO_MODE = 'true'
   ..\.tools\python313\python.exe -m scripts.seed_stage1_demo
   ```

   To reseed, use `-m scripts.seed_stage1_demo --reset`. Reset deletes only `workers.demo_synthetic = true` accounts and their associated demo data.
3. Start PostgreSQL/backend using the repository's development instructions. Keep the API reachable by the phone; the app must use the laptop's LAN address, not `127.0.0.1`, when running on another device.
4. Start Expo and open the app on the phone or web client.
5. Sign in with a synthetic number below. Normal development OTP verification remains enabled; this is not a login bypass.
6. Verify the API health endpoint and make sure the demo database is available.

| Worker | Development sign-in number | Seeded record set |
|---|---|---|
| Meena | `+919000000001` | Tailoring and tuition; four work events; split partial payment; expense, personal transfer, related cash deposit, watermarked sample evidence, unanswered acknowledgment |
| Arun | `+919000000002` | Platform settlement context, independent delivery split payment, fuel and maintenance expenses, merchant collection, unknown and duplicate-described credits |
| Ramesh | `+919000000003` | Quantity-based cooperative supply and direct sale, partial reported settlement, feed expense |

## Presenter script (about 5 minutes)

### 1. Introduce the problem (30 seconds)

“Meena earns from tailoring and tuition. Her work can be real and regular, but cash, UPI, and unpaid balances do not arrive as a salary slip. KANAKKU records what happened with its source and context so the worker can review it and later evidence can be assessed.”

### 2. Show occupation-aware capture (45 seconds)

1. Sign in as Meena and open **Add** → **Stage 1 work and payment**.
2. Show her Tailoring and Home tuition streams and the predefined tailoring services.
3. Scroll to **Pending payments** and open the seeded Lakshmi claim. It reports ₹900 received and ₹600 outstanding.

### 3. Record a split payment and pending balance (60 seconds)

1. Enter a new fictional Nila alteration: agreed work value **₹1,000**, cash **₹400**, UPI **₹200**.
2. Leave the exact work date unset if it is unknown. Leave work completion unknown unless Meena said it was complete.
3. Show the preview: **₹600 reported received; ₹400 outstanding**.
4. Explain that the app persists one work event, two payment claims, payment allocations, the source observation, and a Stage 2 outbox event.
5. Save the record. Show the event ID and **AWAITING_ASSESSMENT** state. Say explicitly that KANAKKU has recorded Meena's claim; it has not independently verified income.

### 4. Attach optional evidence (30 seconds)

1. On the saved Nila capture, choose **Attach evidence** and select a synthetic receipt or screenshot.
2. Point out the attachment status and evidence event ID.
3. Explain that attaching a file does not create another payment and does not establish authenticity.

### 5. Request customer acknowledgment (45 seconds)

1. In Pending payments, choose **Request customer acknowledgment** on Lakshmi. The app creates a scoped, expiring link and opens the phone's share sheet.
2. Open the link in a browser. It shows only the relevant work summary and offers Confirm, Dispute, Not paid, and Work incomplete.
3. Submit a synthetic response. Show the confirmation page's response status.
4. Explain that the response is stored separately from Meena's original statement and creates a `counterparty.responded` event.

The seeded Lakshmi acknowledgment is unanswered. The current build shares a link. After submitting a response, return to Meena's Stage 1 screen and refresh the acknowledgment status. QR rendering has not been integrated yet; do not present a QR as a live feature.

### 6. Record the later ₹600 settlement (45 seconds)

1. Return to the Stage 1 screen and open **Pending payments**.
2. On Lakshmi's work, choose **Record later payment**.
3. Enter ₹600 and choose Cash or UPI, then save.
4. Point out that this payment belongs to the original work event. The obligation is now settled according to the reported claims, so it leaves the known receivables list.

### 7. Explain the architecture boundary (30 seconds)

“All saved claims are traceable and enter a durable outbox for Stage 2. The current handoff waits for assessment; it does not fabricate a trust score or tell a lender the claim is verified. Manual entry is the reliable fallback while the optional local AI dependencies are being installed.”

### Optional: show an expense and transfer (30 seconds)

1. Return to Stage 1 and choose **Record an expense or money movement**.
2. Record a synthetic materials or fuel expense and show it has its own record and handoff event.
3. Switch to **Money movement**, select **Cash deposit**, and record a synthetic amount.
4. Explain that this deposit is stored as a movement, not counted as another customer payment.

### Switch occupations (45 seconds)

Sign out and sign in as Arun, then Ramesh, using their synthetic numbers above. Arun's platform line stores gross, incentives, deductions, and net settlement context in its source observation; the cash/UPI independent delivery and expenses remain separate. Ramesh's quantity and unit stay attached to the cooperative claim. The cooperative identity and record are fictional demo content, not a real partner integration.

## If anything fails

- If a provider or network call fails, preserve the original text and use manual entry.
- If customer acknowledgment is unavailable, the worker's claim remains saved.
- If the customer link is opened twice, the second submission should return an expired/used response.
- Do not use old local-only sample records as proof of server persistence. Only records created in the Stage 1 flow are sent to the Stage 1 API.
- Keep the existing `:8000` service untouched if using a separate local test server.

## Current demo limitations

- No actual audio recording UI until `expo-audio` is installed and connected.
- No local speech model or Qwen runtime until package/model installation is completed and evaluated.
- Customer acknowledgment link works; QR generation does not yet.
- Stage 1 screen includes the local sync queue and server receivables, but the complete action inbox remains unfinished. The backend CSV endpoint accepts and preserves source rows for review, but there is no mobile import/review flow yet.
- Three persistent synthetic profiles are seeded. Treat the included receipt and statement files as synthetic fixtures.
- OCR/evidence storage is implemented, but the flow that decides whether a new image describes an existing claim still needs UI and validation.
