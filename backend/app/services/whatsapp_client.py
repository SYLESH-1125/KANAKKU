"""Sends replies and fetches photos through Meta's WhatsApp Cloud API.

The access token is read from the settings and sent only to Meta. Nothing here logs it, or what a
worker wrote.
"""

import logging

import httpx

from app.core.config import Settings
from app.ingestion.documents.receipt_file import MAX_BYTES

log = logging.getLogger("kanakku.whatsapp")


class MediaProblem(Exception):
    pass


class MetaDeliveryError(Exception):
    """A sanitized error code only; never carries the response body or message text."""

    def __init__(self, code: str) -> None:
        super().__init__(code)
        self.code = code


def meta_error_code(reply: httpx.Response) -> object:
    """The number in Meta's error, never its text, which can repeat what was sent."""
    try:
        return reply.json().get("error", {}).get("code")
    except ValueError:
        return None


class WhatsAppClient:
    def __init__(self, settings: Settings) -> None:
        self._api = settings.whatsapp_api.rstrip("/")
        self._number = settings.whatsapp_phone_number_id
        self._headers = {"Authorization": f"Bearer {settings.whatsapp_token}"}

    def send(self, payload: dict) -> bool:
        """Sends one message and says whether Meta took it. A failure is logged, never raised."""
        accepted, _ = self._send(payload)
        return accepted

    def send_strict(self, payload: dict) -> None:
        """For durable inbound processing: failed replies roll back and retain the message."""
        accepted, code = self._send(payload)
        if not accepted:
            raise MetaDeliveryError(code)

    def _send(self, payload: dict) -> tuple[bool, str]:
        try:
            reply = httpx.post(
                f"{self._api}/{self._number}/messages",
                json={"messaging_product": "whatsapp", **payload},
                headers=self._headers,
                timeout=15,
            )
        except httpx.HTTPError as error:
            log.warning("WhatsApp reply not sent: %s", type(error).__name__)
            return False, "META_TRANSPORT"
        if reply.status_code >= 400:
            # Meta's error code says why, e.g. 131030: the number is not on the test list.
            raw_code = meta_error_code(reply)
            code = f"META_{raw_code}" if isinstance(raw_code, int) else "META_REJECTED"
            log.warning(
                "WhatsApp reply refused with status %s, Meta error %s",
                reply.status_code,
                raw_code,
            )
            return False, code
        return True, ""

    def media(self, media_id: str) -> bytes:
        """The bytes of a photo a worker sent, at most the size the receipt reader accepts."""
        try:
            about = httpx.get(f"{self._api}/{media_id}", headers=self._headers, timeout=15)
            about.raise_for_status()
            url = about.json().get("url")
            if not isinstance(url, str) or not url.startswith("https://"):
                raise MediaProblem("no address")
            with httpx.stream("GET", url, headers=self._headers, timeout=30) as response:
                response.raise_for_status()
                data = bytearray()
                for part in response.iter_bytes():
                    data += part
                    if len(data) > MAX_BYTES:
                        raise MediaProblem("too large")
                return bytes(data)
        except (httpx.HTTPError, ValueError) as error:
            raise MediaProblem(type(error).__name__) from error
