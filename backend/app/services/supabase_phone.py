"""Login codes through Supabase Auth's phone sign-in.

Supabase sends the code (or, for a test number set up in its dashboard, expects a fixed one) and
says whether a typed code is right. KANAKKU keeps its own accounts and sessions; Supabase only
proves the worker holds the phone. The key is sent only to Supabase, and nothing here logs it,
the phone number or the code.
"""

import logging

import httpx

from app.core.config import Settings

log = logging.getLogger("kanakku.supabase")


class LoginServiceDown(Exception):
    pass


class SupabasePhone:
    def __init__(self, settings: Settings) -> None:
        self._auth = settings.supabase_url.rstrip("/") + "/auth/v1"
        self._headers = {"apikey": settings.supabase_key}

    def send(self, phone: str) -> bool:
        """Asks Supabase to send a code. False if it would not."""
        try:
            reply = httpx.post(
                f"{self._auth}/otp", json={"phone": phone}, headers=self._headers, timeout=15
            )
        except httpx.HTTPError as error:
            log.warning("Supabase code not sent: %s", type(error).__name__)
            return False
        if reply.status_code >= 400:
            log.warning("Supabase refused to send a code: status %s", reply.status_code)
            return False
        return True

    def check(self, phone: str, code: str) -> bool:
        """Whether Supabase accepts this code for this phone."""
        try:
            reply = httpx.post(
                f"{self._auth}/verify",
                json={"type": "sms", "phone": phone, "token": code},
                headers=self._headers,
                timeout=15,
            )
        except httpx.HTTPError as error:
            raise LoginServiceDown(type(error).__name__) from error
        if reply.status_code >= 500:
            raise LoginServiceDown(str(reply.status_code))
        return reply.status_code == 200
