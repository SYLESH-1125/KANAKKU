"""Send Meta's standard hello_world template to the configured test recipient only.

Run from the backend directory with ``python -m app.services.whatsapp_smoke_test``.
This never prints credentials or sends worker financial information.
"""

import sys

from app.core.config import get_settings
from app.services.whatsapp_client import WhatsAppClient


def main() -> int:
    settings = get_settings()
    recipient = settings.whatsapp_test_recipient.strip()
    if not settings.whatsapp_ready:
        print("WhatsApp is not enabled or required backend settings are missing.")
        return 2
    if not recipient.isdigit() or not 8 <= len(recipient) <= 15:
        print("Set KANAKKU_WHATSAPP_TEST_RECIPIENT to the approved test recipient number.")
        return 2
    accepted = WhatsAppClient(settings).send(
        {
            "to": recipient,
            "type": "template",
            "template": {"name": "hello_world", "language": {"code": "en_US"}},
        }
    )
    if accepted:
        print("Meta accepted the hello_world test message; check recipient delivery separately.")
        return 0
    print("Meta did not accept the hello_world test message; inspect the sanitized backend error code.")
    return 1


if __name__ == "__main__":
    sys.exit(main())
