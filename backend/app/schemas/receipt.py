from datetime import date
from typing import Literal

from pydantic import BaseModel, ConfigDict
from pydantic.alias_generators import to_camel


class ReceiptReading(BaseModel):
    """What the text of a payment receipt says. It is a reading, not proof, and is never stored here."""

    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)

    amount_paise: int | None
    paid_on: date | None
    reference: str | None
    """The bank's own number for the payment (UTR / UPI reference)."""
    outcome: Literal["SUCCESS", "FAILED", "PENDING", "UNKNOWN"]
    method: Literal["UPI", "BANK"]
    received: bool | None
    """True when the receipt is clearly from the person who got the money. Otherwise unknown:
    a "Paid to" receipt can be the worker's spending or a customer's screenshot of their payment."""
    payer: str | None
    payee: str | None
