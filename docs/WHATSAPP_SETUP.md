# WhatsApp Cloud API setup and test status

Updated: 2026-12-18.

## Current status

| Capability | State | Evidence / boundary |
|---|---|---|
| Credentials and provider configuration | LIVE_VERIFIED | After token rotation, the secret-safe Meta readiness check returned `WhatsApp settings accepted by Meta.` Secret values were not printed. |
| Meta phone-number lookup | LIVE_VERIFIED | The configured phone-number ID was accepted by Graph API v25.0. |
| Outbound API test | LIVE_VERIFIED | After token rotation, the smoke test submitted Meta's standard `hello_world` template to the configured test recipient; Meta accepted it. Delivery is not independently confirmed. |
| Webhook signature and verification logic | LIVE_VERIFIED | Meta's callback challenge succeeded and a real signed inbound `Hi` reached the handler. |
| Restricted local webhook ingress | LOCAL_VERIFIED | `backend/app/whatsapp_ingress.py` accepts only the exact webhook GET/POST route, checks challenge/signature, caps payloads and forwards to the loopback API. |
| Cloudflare Quick Tunnel | LIVE_VERIFIED | API and restricted ingress were restarted to load `.env`; the existing `cloudflared` process was preserved. Local ingress and public callback challenges returned HTTP 200. |
| Public inbound webhook and bot reply | LIVE_VERIFIED (fresh reply pending) | A previous real `Hi` received the generic unlinked bot reply. The user is sending a fresh `Hi` after token reload; no linked financial interaction has been live-tested. |
| Canonical Stage 1 writes through WhatsApp | LOCAL_VERIFIED | Worker-confirmed work receipts, expenses and non-income movements use the Stage 1 services and transactional outbox. Existing phone sync records are projections only. Automated PostgreSQL tests verify persistence and Stage 2 consumption; a real linked Meta financial entry has not been performed. |
| WhatsApp audio notes | IMPLEMENTED_UNVERIFIED | Audio media is bounded by the existing Meta client and passed to local Faster Whisper, then the editable transcript enters the same worker-review flow. Tests stub the transcription adapter; real WhatsApp audio and physical-device language accuracy remain unverified. |
| Balance and receipt queries | LOCAL_VERIFIED | `pending`, `receipts`, `inbox` and `help` queries use only the linked worker's canonical records. |
| Existing receivable settlement | LOCAL_VERIFIED | A matching customer's open obligation prompts the worker to choose the original work or a new job. A chosen settlement creates a payment allocation on the existing work event. |
| Alternate number ownership | LOCAL_VERIFIED | A selected Indian WhatsApp number must deliver the one-time code through the signed webhook. Shared demo workers cannot link real alternate numbers. Backend and mobile tests cover sender mismatch and automatic status refresh. |
| Durable inbound queue | LOCAL_VERIFIED | Signed incoming messages are stored before webhook acknowledgment and retried up to five times after processing failure. |
| Financial safety | LOCAL_VERIFIED | Local regression tests prove business expenses and family transfers are not payment claims, future/unpaid statements are refused as receipts, and a stale unpaid draft is dropped. |

The local ignored `backend/.env` contains the configured secrets and non-secret Meta IDs. It is not tracked. Never print or share secret values. The provider is enabled in that local file; disabling it and restarting the backend turns the provider off. On 2026-12-18, the local webhook verify token was rotated after access-log exposure. Its latest value is not shown here; the already-verified Meta subscription continues to accept signed POST events, but a future GET re-verification requires the latest token.

## Callback endpoint

Current Quick Tunnel host (valid only while its tunnel process is running):

```text
https://operate-buck-stop-quote.trycloudflare.com
```

Register this complete callback URL in Meta:

```text
https://operate-buck-stop-quote.trycloudflare.com/api/v1/whatsapp/webhook
```

The callback path is exactly `/api/v1/whatsapp/webhook`. The app handles Meta's GET challenge at that path and signed POST message notifications at the same path. In the Meta app's WhatsApp webhook configuration, subscribe to the `messages` field. Ensure the app is subscribed to the configured WhatsApp Business Account; Meta exposes this as the WABA `subscribed_apps` relationship. Enter the value already stored in `KANAKKU_WHATSAPP_VERIFY_TOKEN` into Meta's Verify Token field; do not put it in chat.

## Start the API and restricted ingress (PowerShell)

Run the API in one terminal. The mobile app reaches it on the LAN; the Cloudflare Tunnel still targets only the restricted loopback ingress.

```powershell
$root = "C:\Users\SANJAY S\Downloads\kanakku"
Set-Location "$root\backend"
$env:PYTHONPATH = (Resolve-Path ".venv\Lib\site-packages").Path
$env:HF_HOME = "$root\.tools\huggingface"
& "$root\.tools\python313\python.exe" -m uvicorn app.main:app --host 0.0.0.0 --port 8000
```

In a second PowerShell window, perform the read-only Meta configuration check (no message is sent):

```powershell
$root = "C:\Users\SANJAY S\Downloads\kanakku"
Set-Location "$root\backend"
$env:PYTHONPATH = (Resolve-Path ".venv\Lib\site-packages").Path
& "$root\.tools\python313\python.exe" -m app.services.whatsapp_check
```

Expected success is `WhatsApp settings accepted by Meta.` It does not print token or secret contents.

Run the dedicated ingress in a second terminal. It binds only to loopback on port 8001:

```powershell
$root = "C:\Users\SANJAY S\Downloads\kanakku"
Set-Location "$root\backend"
$env:PYTHONPATH = (Resolve-Path ".venv\Lib\site-packages").Path
& "$root\.tools\python313\python.exe" -m uvicorn app.whatsapp_ingress:app --host 127.0.0.1 --port 8001 --no-access-log
```

The ingress disables docs/OpenAPI, accepts only `/api/v1/whatsapp/webhook` with GET or POST, validates the Meta verify challenge or `X-Hub-Signature-256`, enforces a 1 MB body limit and forwards to the same API endpoint on `127.0.0.1:8000`. Other paths return 404. The backend verifies the forwarded request again. Access-log filtering redacts both dotted and underscored verify-token query spellings; ingress access logging is disabled.

## Start the temporary Cloudflare Quick Tunnel

Cloudflare Quick Tunnels generate a temporary random `trycloudflare.com` hostname without requiring a Cloudflare-managed domain. The local executable was downloaded from Cloudflare's official release and its Authenticode signature was verified as Cloudflare, Inc. ([official downloads](https://developers.cloudflare.com/tunnel/downloads/)).

```powershell
$root = "C:\Users\SANJAY S\Downloads\kanakku"
& "$root\.tools\cloudflared.exe" --version
& "$root\.tools\cloudflared.exe" tunnel --url http://127.0.0.1:8001
```

Keep this process running and copy the `https://<random-words>.trycloudflare.com` URL it prints. The current session generated `https://operate-buck-stop-quote.trycloudflare.com`. The tunnel targets the dedicated ingress on port 8001, never the full API on port 8000. Do not use the temporary hostname for production; it changes after restart. Cloudflare describes Quick Tunnels as temporary development tunnels [here](https://developers.cloudflare.com/tunnel/get-started/trycloudflare/).

## Configure Meta and exercise inbound safely

In Meta Developers for the configured app:

1. Open **WhatsApp → Configuration → Webhooks** (label may vary by dashboard version).
2. The callback is already verified. If Meta asks to verify it again after the local token rotation, set Callback URL to `https://operate-buck-stop-quote.trycloudflare.com/api/v1/whatsapp/webhook` and copy the current `KANAKKU_WHATSAPP_VERIFY_TOKEN` to the local clipboard without printing it:

   ```powershell
   $root = "C:\Users\SANJAY S\Downloads\kanakku"
   $line = Get-Content "$root\backend\.env" | Where-Object { $_.StartsWith("KANAKKU_WHATSAPP_VERIFY_TOKEN=") } | Select-Object -First 1
   if (-not $line) { throw "Webhook verify token is missing." }
   $value = $line.Substring("KANAKKU_WHATSAPP_VERIFY_TOKEN=".Length)
   Set-Clipboard -Value $value
   Remove-Variable value, line
   ```
3. Verify and save the callback, then subscribe the WhatsApp `messages` field and confirm the app is subscribed to the WABA.
4. From the configured test recipient (`+91 6382130143`), send only `Hi` to the configured test sender (`+1 555 634 8309`). Keep that WhatsApp sender unlinked to a KANAKKU worker. The expected result is a generic unlinked/help response and no financial record. This exact generic reply was previously confirmed by the user.
5. Check the backend terminal for the webhook request. The route rejects unsigned POST payloads and invalid GET verification tokens.

The generic unlinked-number check above does not exercise worker capture. Local database tests cover linking, canonical financial writes and worker review. Do not perform a live linked financial save unless you are using synthetic test data and the dedicated test worker. The real outbound API test has already been submitted successfully; do not repeat it unless needed.

To verify ingress isolation, request the tunnel root URL or `/api/v1/health`; both should return 404. Meta's callback verification is the actual GET challenge test.

## Configuration keys

Required to activate the provider:

- `KANAKKU_ENABLE_WHATSAPP=true`
- `KANAKKU_WHATSAPP_TOKEN`
- `KANAKKU_WHATSAPP_PHONE_NUMBER_ID`
- `KANAKKU_WHATSAPP_APP_SECRET`
- `KANAKKU_WHATSAPP_VERIFY_TOKEN`
- `KANAKKU_WHATSAPP_NUMBER`
- `KANAKKU_WHATSAPP_API=https://graph.facebook.com/v25.0`

Dashboard metadata, not used for authorization or delivery:

- `KANAKKU_WHATSAPP_BUSINESS_ACCOUNT_ID`
- `KANAKKU_WHATSAPP_APP_ID`
- `KANAKKU_WHATSAPP_TEST_SENDER`
- `KANAKKU_WHATSAPP_TEST_RECIPIENT`

Credentials remain backend-only. The test recipient must be an allowed recipient in Meta's test setup. App access-token permissions and test-number restrictions are controlled by Meta.

## Limitations

- Inbound callback verification and public HTTPS challenge passed after environment reload. The user previously confirmed a real generic unlinked `Hi` reply; fresh post-restart reply confirmation is pending. Inbound message IDs are persisted for deduplication.
- Some replies were refused by Meta with error `131030`; the test recipient may not have been on the sender's allowed recipient list for all attempts.
- Outbound acceptance verifies Graph API submission only; delivery status needs a status webhook or recipient confirmation.
- A live linked Meta financial capture and live WhatsApp audio-note transcription have not been verified. Local PostgreSQL tests cover secure account linking, canonical work/expense/movement writes, existing-receivable settlement and Stage 2 handoff. Use a synthetic worker and explicit one-time link for any live capture test.
- Signed inbound messages enter the PostgreSQL queue before HTTP 200. The worker retries transient processing failures up to five times. Meta submission acceptance is not proof of delivery, and a crash between a successful outbound submission and the database commit can repeat a reply.
- An alternate WhatsApp number can be linked only by a signed inbound message from that selected number. Shared synthetic demo accounts cannot link a real alternate number; use a private worker account for live rehearsal. The login number is unchanged.
- A WhatsApp message accepts one financial amount per reviewed draft. Multi-payment split claims should be entered through the mobile capture form; the bot safely asks about an existing customer balance before creating a new job.
- Text/voice support does not prove source authenticity. Message statements remain worker claims; screenshots/customer replies are separate observations and require Stage 2 assessment.
- Focused tests: `pytest tests/api/test_whatsapp.py tests/api/test_stage2_reconciliation.py -q` — **33 passed**; the full backend suite had **253 passed before the additional repair test**. WhatsApp transcription tests stub ASR rather than downloading a real Meta voice note.

## Safe outbound smoke test

From `backend/`, run `python -m app.services.whatsapp_smoke_test`. It sends only Meta's standard `hello_world` template to `KANAKKU_WHATSAPP_TEST_RECIPIENT`, never prints credentials and reports API acceptance separately from delivery.
