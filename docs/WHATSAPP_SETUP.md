# WhatsApp Cloud API setup and test status

Updated: 2026-12-17.

## Current status

| Capability | State | Evidence / boundary |
|---|---|---|
| Credentials and provider configuration | LOCAL_VERIFIED | Backend settings load the enabled provider and required credential fields. Secret values are never printed in the readiness output. |
| Meta phone-number lookup | LIVE_VERIFIED | The configured phone-number ID was accepted by Graph API v25.0. |
| Outbound API test | LIVE_VERIFIED | Meta accepted one `hello_world` template test message to the configured test recipient. This confirms API submission, not delivery or a reply. |
| Webhook signature and verification logic | LIVE_VERIFIED | Meta's callback challenge succeeded and a real signed inbound `Hi` reached the handler. |
| Restricted local webhook ingress | LOCAL_VERIFIED | `backend/app/whatsapp_ingress.py` accepts only the exact webhook GET/POST route, checks challenge/signature, caps payloads and forwards to the loopback API. |
| Cloudflare Quick Tunnel | IMPLEMENTED_UNVERIFIED | Project-local Cloudflare-signed `cloudflared` installed at `.tools/cloudflared.exe`. The temporary public URL is produced at startup. |
| Public inbound webhook and bot reply | LIVE_VERIFIED | Meta callback verification succeeded; the user sent `Hi` and confirmed a generic unlinked bot reply. |
| Canonical Stage 1 writes through WhatsApp | NOT_IMPLEMENTED | The existing linked text flow saves the legacy transaction/sync model. Do not link an account or confirm a financial save through WhatsApp until this adapter uses the canonical Stage 1 service. |
| WhatsApp audio notes | NOT_IMPLEMENTED | The webhook does not route audio notes through the shared Whisper capture flow. |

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

Run the API in one terminal. It binds only to loopback and is not the Cloudflare Tunnel origin.

```powershell
$root = "C:\Users\SANJAY S\Downloads\kanakku"
Set-Location "$root\backend"
$env:PYTHONPATH = (Resolve-Path ".tools\site-packages").Path + ";" + (Resolve-Path ".venv\Lib\site-packages").Path
$env:HF_HOME = "$root\.tools\huggingface"
& "$root\.tools\python313\python.exe" -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

In a second PowerShell window, perform the read-only Meta configuration check (no message is sent):

```powershell
$root = "C:\Users\SANJAY S\Downloads\kanakku"
Set-Location "$root\backend"
$env:PYTHONPATH = (Resolve-Path ".tools\site-packages").Path + ";" + (Resolve-Path ".venv\Lib\site-packages").Path
& "$root\.tools\python313\python.exe" -m app.services.whatsapp_check
```

Expected success is `WhatsApp settings accepted by Meta.` It does not print token or secret contents.

Run the dedicated ingress in a second terminal. It binds only to loopback on port 8001:

```powershell
$root = "C:\Users\SANJAY S\Downloads\kanakku"
Set-Location "$root\backend"
$env:PYTHONPATH = (Resolve-Path ".tools\site-packages").Path + ";" + (Resolve-Path ".venv\Lib\site-packages").Path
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
4. From the configured test recipient (`+91 6382130143`), send only `Hi` to the configured test sender (`+1 555 634 8309`). Keep that WhatsApp sender unlinked to a KANAKKU worker. The expected result is a generic unlinked/help response and no financial record.
5. Check the backend terminal for the webhook request. The route rejects unsigned POST payloads and invalid GET verification tokens.

Do not send a financial statement, link a worker, or press a WhatsApp “Save” action in this test: the current adapter still writes the legacy transaction model rather than Stage 1 work/payment claims. The real outbound API test has already been submitted successfully; do not repeat it unless you need another test message.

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

- Inbound callback verification and a test `Hi` with the generic bot response have been verified. A local database health check passed; the received event identifiers are persisted for deduplication.
- Some replies were refused by Meta with error `131030`; the test recipient may not have been on the sender's allowed recipient list for all attempts.
- Outbound acceptance verifies Graph API submission only; delivery status needs a status webhook or recipient confirmation.
- The WhatsApp linked capture path currently saves the legacy transaction/sync model. It is not a canonical Stage 1 financial capture path.
- Audio notes and a durable message queue are not implemented. A crash after the webhook returns HTTP 200 could lose the message; keep this integration on test traffic only.
