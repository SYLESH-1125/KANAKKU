"""Checks the WhatsApp settings against Meta without sending anything or showing a secret.

Run from the backend folder:  .venv/Scripts/python -m app.services.whatsapp_check
It asks Meta about the configured phone number, which works only when the access token is valid
and belongs to that number.
"""

import sys

import httpx

from app.core.config import Settings, get_settings
from app.services.whatsapp_client import meta_error_code

NAMES = {
    "whatsapp_token": "KANAKKU_WHATSAPP_TOKEN",
    "whatsapp_phone_number_id": "KANAKKU_WHATSAPP_PHONE_NUMBER_ID",
    "whatsapp_app_secret": "KANAKKU_WHATSAPP_APP_SECRET",
    "whatsapp_verify_token": "KANAKKU_WHATSAPP_VERIFY_TOKEN",
    "whatsapp_number": "KANAKKU_WHATSAPP_NUMBER",
}


def check(settings: Settings) -> list[str]:
    """What is wrong, in plain words. Empty when Meta accepts the settings."""
    if not settings.enable_whatsapp:
        return ["WhatsApp is disabled: set KANAKKU_ENABLE_WHATSAPP=true in backend/.env."]
    missing = [env for field, env in NAMES.items() if not getattr(settings, field)]
    # Without these Meta cannot be asked. The number can be read from Meta's answer.
    if any(name != NAMES["whatsapp_number"] for name in missing):
        return [f"Not set in backend/.env: {name}" for name in missing]
    problems = []
    if settings.whatsapp_number and not settings.whatsapp_number.isdigit():
        problems.append("KANAKKU_WHATSAPP_NUMBER must be digits only, with the country code.")
    if not settings.whatsapp_phone_number_id.isdigit():
        problems.append("KANAKKU_WHATSAPP_PHONE_NUMBER_ID must be the long ID, digits only.")
    try:
        reply = httpx.get(
            f"{settings.whatsapp_api.rstrip('/')}/{settings.whatsapp_phone_number_id}",
            params={"fields": "display_phone_number,verified_name"},
            headers={"Authorization": f"Bearer {settings.whatsapp_token}"},
            timeout=15,
        )
    except httpx.HTTPError as error:
        return [*problems, f"Could not reach Meta: {type(error).__name__}"]
    if reply.status_code != 200:
        code = meta_error_code(reply)
        why = {
            190: "the access token is wrong or has expired (temporary tokens last 24 hours)",
            100: "the phone number ID is wrong, or the token is for another app",
        }.get(code, "see Meta's error code list")
        return [
            *problems,
            f"Meta refused the settings (status {reply.status_code}, error {code}): {why}.",
        ]
    shown = "".join(ch for ch in reply.json().get("display_phone_number", "") if ch.isdigit())
    if not settings.whatsapp_number:
        problems.append(f"Not set in backend/.env: KANAKKU_WHATSAPP_NUMBER (Meta has {shown}).")
    elif shown and shown != settings.whatsapp_number:
        problems.append(f"KANAKKU_WHATSAPP_NUMBER does not match the number Meta has ({shown}).")
    return problems


if __name__ == "__main__":
    found = check(get_settings())
    for line in found:
        print("Problem:", line)
    if not found:
        print("WhatsApp settings accepted by Meta.")
    sys.exit(1 if found else 0)
