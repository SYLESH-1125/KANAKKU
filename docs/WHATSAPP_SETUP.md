# WhatsApp integration status and setup

Updated: 2026-12-17.

## What already exists

| Capability | State | Evidence / boundary |
|---|---|---|
| Meta Cloud API sender and bounded media downloader | IMPLEMENTED_UNVERIFIED | `backend/app/services/whatsapp_client.py`; calls the Graph API with backend-only token and caps media downloads. No Meta account credentials are configured. |
| Webhook verification and message signature | LOCAL_VERIFIED | `backend/app/api/whatsapp.py` checks the verify token and `X-Hub-Signature-256`; API tests use a fake sender and synthetic signed requests. |
| Worker linking | LOCAL_VERIFIED | App creates a short-lived one-time code; sender must message it from the account phone. The bot stores explicit WhatsApp consent. |
| Text capture and reviewed save | LOCAL_VERIFIED | Text/interactive flows create a draft, ask for missing fields and require Save. Existing save writes the legacy transaction/sync model, not the new Stage 1 work/payment claims. |
| Receipt-image capture | LOCAL_VERIFIED with mocked OCR in API tests | Existing RapidOCR parser and mismatch prompt distinguish receipt observation from the worker's message. External Meta media retrieval and real receipt OCR were not exercised here. |
| Audio notes, Stage 1 split payments and unified capture service | NOT_IMPLEMENTED | Webhook handler currently handles text, interactive replies, images and documents; it does not accept WhatsApp audio or write the new Stage 1 claim model. |
| Live Meta account and phone number | BLOCKED on account setup | `backend/.env` has no WhatsApp API credentials. The requested display number has been set locally, but no phone-number ID/token exists to send or receive messages. |
| Local simulator | SIMULATED ONLY IN TESTS | Automated tests use a fake Meta sender. There is no separate interactive local simulator endpoint. |

`KANAKKU_ENABLE_WHATSAPP` now defaults to `false`. Credentials do not activate webhooks or outbound sends unless the flag is turned on and all required values exist. The local, ignored `backend/.env` now sets the display/chat number to `916382130143`. The provider remains off until Meta setup is complete.

## Credentials and identifiers needed

Configure these in `backend/.env` only; never paste token or app-secret values into chat or commit them:

- `KANAKKU_ENABLE_WHATSAPP=true`
- `KANAKKU_WHATSAPP_NUMBER=916382130143` — display/chat number in digits with country code.
- `KANAKKU_WHATSAPP_PHONE_NUMBER_ID=...` — Meta's business phone-number ID. This is **not** the phone number.
- `KANAKKU_WHATSAPP_TOKEN=...` — server access token with the required WhatsApp permissions.
- `KANAKKU_WHATSAPP_APP_SECRET=...` — Meta app secret used to authenticate webhook payloads.
- `KANAKKU_WHATSAPP_VERIFY_TOKEN=...` — a private random string you choose and enter identically in Meta's webhook setup.

The code uses an access token for the configured phone-number ID. For a durable server integration, use a system-user token assigned to the WhatsApp Business Account and the WhatsApp messaging/management permissions. Meta documents system-user token management [here](https://developers.facebook.com/docs/business-management-apis/system-users/install-apps-and-generate-tokens/) and the phone-number registration edge [here](https://developers.facebook.com/docs/graph-api/reference/whats-app-business-account-to-number-current-status/register/).

## Meta account steps

1. Sign into the Meta Business account that owns KANAKKU's WhatsApp app/WABA.
2. In Meta Developers, open the app's WhatsApp product/API Setup. Add or select `6382130143` with India country code, complete the phone verification flow, and note the **Phone number ID**. Do not deregister or remove an existing WhatsApp number from another account/app as a guess; if the number is already in use, review Meta's current coexistence/migration options before changing it.
3. Create a System User token with only the WhatsApp assets and permissions needed for messaging/management. Configure it directly in the local backend `.env`; do not send its value to me.
4. Copy the Meta App Secret into `KANAKKU_WHATSAPP_APP_SECRET`. Generate a separate random webhook verify string and set it as `KANAKKU_WHATSAPP_VERIFY_TOKEN` in both places.
5. Deploy/reuse a publicly reachable HTTPS backend URL. A laptop localhost or LAN address cannot receive Meta's webhook. Set the callback URL to `https://<host>/api/v1/whatsapp/webhook`, enter the same verify token, and subscribe the WhatsApp `messages` webhook field. Meta's webhook guide requires HTTPS, challenge verification, and recommends validating the SHA-256 request signature; this repository implements those checks ([Meta webhook guide](https://developers.facebook.com/docs/graph-api/webhooks/getting-started/)).
6. Turn on `KANAKKU_ENABLE_WHATSAPP`, restart the backend, and run the read-only connection check below. This verifies the configured phone-number ID and returned display number without sending a message.
7. Send a test message from an allowed test recipient, link it through the authenticated KANAKKU account, then verify inbound webhook, draft review, explicit save, and response delivery. No messages are sent by the connection check.

If the number is already used by WhatsApp Messenger/Business, pause before removing it. Meta's newer Business Platform documents coexistence options, but eligibility and migration depend on the existing account ([WhatsApp Business Platform overview](https://developers.facebook.com/documentation/business-messaging/whatsapp/overview)).

## Local diagnostic

From PowerShell:

```powershell
Set-Location "C:\Users\SANJAY S\Downloads\kanakku\backend"
$env:PYTHONPATH = (Resolve-Path ".venv\Lib\site-packages").Path
..\.tools\python313\python.exe -m app.services.whatsapp_check
```

The diagnostic reports missing variable names, token expiry/permission/ID failures, or a display-number mismatch; it never prints the token. It performs a read-only Graph API lookup when credentials are configured. Restart FastAPI after changing `.env` because settings are read at process startup.

## Current release limitations

- Live Meta access remains unverified until the business phone is registered, credentials are configured and the webhook is reachable over HTTPS.
- WhatsApp's current capture path saves a single legacy transaction; Stage 1 work with several payment claims still needs a shared channel-to-capture integration.
- WhatsApp voice notes and the requested guided IVR are not implemented.
- Webhook messages are deduplicated, but sending and processing are not backed by a durable queue; an app crash after returning HTTP 200 can lose a message. A production webhook should persist accepted events before acknowledging them.
