"""Reads a short payment message such as "500 blouse stitching from Lakshmi cash".

Only what the message clearly says is filled in. Two different amounts, or an amount that could be
a date, leave the amount empty so that the worker is asked instead of guessed for.
"""

import re
from dataclasses import dataclass, field
from datetime import date, timedelta
from typing import Literal

Method = Literal["CASH", "UPI", "BANK"]

_MONEY_SIGN = re.compile(r"(?:₹|\brs\.?|\binr)\s*(\d[\d,]*(?:\.\d{1,2})?)", re.IGNORECASE)
_DAY = re.compile(r"\b(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2}|\d{4}))?\b")
_NUMBER = re.compile(r"(?<![\w.,/-])(\d{1,3}(?:,\d{2,3})+|\d{1,7})(?:\.(\d{1,2}))?(?![\w,/-])")
# Split on spaces and punctuation, not on letters: Tamil and Hindi vowel signs are not \w.
_WORD = re.compile(r"[^\s\d.,;:!?()\[\]\"'/₹+*#&@_-]+")

_TODAY = {"today", "இன்று", "आज"}
_YESTERDAY = {"yesterday", "நேற்று"}
_METHODS: dict[str, Method] = {
    "cash": "CASH",
    "காசு": "CASH",
    "பணம்": "CASH",
    "नकद": "CASH",
    "कैश": "CASH",
    "upi": "UPI",
    "gpay": "UPI",
    "googlepay": "UPI",
    "phonepe": "UPI",
    "paytm": "UPI",
    "bhim": "UPI",
    "bank": "BANK",
    "neft": "BANK",
    "imps": "BANK",
    "rtgs": "BANK",
}
_PART = {"part", "partial", "advance", "balance", "பாக்கி", "முன்பணம்", "अग्रिम", "बाकी"}
_OUT = {"paid", "spent", "bought", "gave", "expense", "purchase", "செலவு", "खर्च"}
_IN = {"got", "received", "earned", "வரவு", "मिला", "मिले"}
_FROM = {"from"}
_TO = {"to"}
_FILLER = {"for", "on", "by", "via", "the", "a", "an", "and", "payment", "rupees", "rs", "inr"}


@dataclass
class MessageFacts:
    amount_paise: int | None = None
    several_amounts: bool = False
    occurred_on: date | None = None
    payment_method: Method | None = None
    direction: Literal["IN", "OUT"] | None = None
    part_payment: bool = False
    customer_name: str | None = None
    description: str | None = None
    said: set[str] = field(default_factory=set)
    """Which of the above the message gave."""


def paise(whole: str, fraction: str | None = None) -> int | None:
    rupees = int(whole.replace(",", ""))
    value = rupees * 100 + int((fraction or "").ljust(2, "0")[:2] or 0)
    return value if 0 < value <= 1_00_00_000 * 100 else None


def read_amount(text: str) -> int | None:
    """One amount, with or without ₹, or None."""
    signed = _MONEY_SIGN.fullmatch(text.strip())
    if signed:
        whole, _, fraction = signed.group(1).partition(".")
        return paise(whole, fraction or None)
    bare = _NUMBER.fullmatch(text.strip())
    return paise(bare.group(1), bare.group(2)) if bare else None


def read_day(text: str, today: date) -> date | None:
    """A day such as 12/12, 12-12-2026, today or yesterday. Never a day after today."""
    lowered = text.strip().lower()
    if lowered in _TODAY:
        return today
    if lowered in _YESTERDAY:
        return today - timedelta(days=1)
    found = _DAY.fullmatch(lowered)
    return _day(found, today) if found else None


def _day(found: re.Match, today: date) -> date | None:
    day, month, year = found.groups()
    if year is None:
        number = today.year
    else:
        number = int(year) + (2000 if len(year) == 2 else 0)
    try:
        when = date(number, int(month), int(day))
    except ValueError:
        return None
    if year is None and when > today:
        when = when.replace(year=number - 1)
    return when if when <= today else None


def parse_message(text: str, today: date) -> MessageFacts:
    facts = MessageFacts()
    rest = text[:500]

    days = list(_DAY.finditer(rest))
    for found in days:
        when = _day(found, today)
        if when:
            facts.occurred_on = when
            facts.said.add("occurred_on")
    rest = _DAY.sub(" ", rest)

    amounts = {paise(*found.group(1).partition(".")[::2]) for found in _MONEY_SIGN.finditer(rest)}
    rest = _MONEY_SIGN.sub(" ", rest)
    if not amounts:
        amounts = {paise(found.group(1), found.group(2)) for found in _NUMBER.finditer(rest)}
    rest = _NUMBER.sub(" ", rest)
    amounts.discard(None)
    if len(amounts) == 1:
        facts.amount_paise = amounts.pop()
        facts.said.add("amount_paise")
    elif amounts:
        facts.several_amounts = True

    words = _WORD.findall(rest)
    kept: list[str] = []
    index = 0
    while index < len(words):
        word = words[index]
        lowered = word.lower()
        if lowered in _TODAY | _YESTERDAY:
            facts.occurred_on = read_day(lowered, today)
            facts.said.add("occurred_on")
        elif lowered.replace("-", "") in _METHODS:
            facts.payment_method = _METHODS[lowered.replace("-", "")]
            facts.said.add("payment_method")
        elif lowered == "google" and index + 1 < len(words) and words[index + 1].lower() == "pay":
            facts.payment_method = "UPI"
            facts.said.add("payment_method")
            index += 1
        elif lowered in _PART:
            facts.part_payment = True
            facts.said.add("part_payment")
        elif lowered in _OUT:
            facts.direction = "OUT"
            facts.said.add("direction")
        elif lowered in _IN:
            facts.direction = "IN"
            facts.said.add("direction")
        elif lowered in _FROM | _TO and index + 1 < len(words):
            # "from Lakshmi", "to Ravi Kumar": up to three names that start with a capital.
            if facts.direction is None:
                facts.direction = "IN" if lowered in _FROM else "OUT"
                facts.said.add("direction")
            name: list[str] = []
            while (
                index + 1 < len(words)
                and len(name) < 3
                and words[index + 1][:1].isupper()
                and words[index + 1].lower() not in _METHODS
            ):
                index += 1
                name.append(words[index])
            if name:
                facts.customer_name = " ".join(name)[:60]
                facts.said.add("customer_name")
            else:
                kept.append(word)
        elif lowered not in _FILLER:
            kept.append(word)
        index += 1

    description = " ".join(kept).strip()
    if description:
        facts.description = description[:120]
        facts.said.add("description")
    return facts
