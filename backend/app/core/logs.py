import logging
import re

_LINK = re.compile(r"/c/[^?\s]+")
_VERIFY = re.compile(r"((?:hub[._-])verify[._-]token=)[^&\s]*", re.IGNORECASE)
_DEMO_CALLBACK = re.compile(r"(/api/v1/verification/digilocker/callback)\?[^\s\"]+")


class HideLinks(logging.Filter):
    """Keeps passwords that travel in addresses out of the access log: customer links, and the
    token Meta sends when it checks the WhatsApp webhook."""

    def filter(self, record: logging.LogRecord) -> bool:
        if isinstance(record.args, tuple):
            record.args = tuple(_hide(one) if isinstance(one, str) else one for one in record.args)
        return True


def _hide(text: str) -> str:
    return _DEMO_CALLBACK.sub(r"\1?redacted", _VERIFY.sub(r"\1...", _LINK.sub("/c/...", text)))


def hide_links_in_access_log() -> None:
    logging.getLogger("uvicorn.access").addFilter(HideLinks())
