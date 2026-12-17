"""Finds the payment details in the lines of a receipt.

Only clear readings are returned. Anything doubtful is left empty for the worker to fill in.
"""

import re
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date
from typing import Literal

from app.schemas.receipt import ReceiptReading

MAX_PAISE = 1_00_00_000 * 100  # ₹1 crore, the same limit as the app


@dataclass(frozen=True)
class Line:
    text: str
    height: float = 0
    """How tall the letters are. Payment apps show the amount paid in the largest letters."""


def parse_receipt(lines: Sequence[Line], *, today: date) -> ReceiptReading:
    texts = [line.text.strip() for line in lines]
    page = "\n".join(texts)
    payer, payee, received = _people(texts)
    reference = _reference(texts)
    return ReceiptReading(
        amount_paise=_amount(lines),
        paid_on=_paid_on(texts, today),
        reference=reference,
        outcome=_outcome(page),
        method=_method(page, reference),
        received=received,
        payer=payer,
        payee=payee,
    )


# Outcome. A failure anywhere wins: better to ask again than to count money that never came.
_FAILED = re.compile(
    r"\b(failed|failure|declined|unsuccessful|cancelled|rejected|reversed|refunded)\b",
    re.IGNORECASE,
)
_PENDING = re.compile(r"\b(pending|processing|in progress|awaiting)\b", re.IGNORECASE)
_SUCCESS = re.compile(
    r"\b(success|successful|successfully|completed|money received|payment received|money sent)\b",
    re.IGNORECASE,
)


def _outcome(page: str) -> Literal["SUCCESS", "FAILED", "PENDING", "UNKNOWN"]:
    if _FAILED.search(page):
        return "FAILED"
    if _PENDING.search(page):
        return "PENDING"
    return "SUCCESS" if _SUCCESS.search(page) else "UNKNOWN"


# Amount. It must carry a rupee sign: the sign is easily misread as a digit, and a bare number
# could be anything.
_AMOUNT = re.compile(
    r"(?:₹|\bRs\.?|\bINR)\s*(\d{1,3}(?:,\d{2,3})+|\d+)(?:\.(\d{1,2}))?(?![\d,])", re.IGNORECASE
)
_NOT_THE_PAYMENT = re.compile(
    r"balance|cashback|reward|\bfees?\b|charge|discount|limit|\bsave", re.IGNORECASE
)


def _amount(lines: Sequence[Line]) -> int | None:
    found: list[tuple[float, int]] = []
    for line in lines:
        if _NOT_THE_PAYMENT.search(line.text):
            continue
        for rupees, paise in _AMOUNT.findall(line.text):
            value = int(rupees.replace(",", "")) * 100 + int(paise.ljust(2, "0") or 0)
            if 0 < value <= MAX_PAISE:
                found.append((line.height, value))
    if not found:
        return _standout_amount(lines)
    tallest = max(height for height, _ in found)
    largest = {value for height, value in found if height >= tallest * 0.85}
    return largest.pop() if len(largest) == 1 else None


# Payment apps print the amount far larger than anything else, and the reader often loses the
# large rupee sign. A plain money-shaped number is used only when it stands out like that.
_BARE_AMOUNT = re.compile(r"(\d{1,3}(?:,\d{2,3})+|\d{1,7})(?:\.(\d{1,2}))?")
STANDS_OUT = 2.0
"""How many times taller than the page's usual letters the amount must be."""


def _standout_amount(lines: Sequence[Line]) -> int | None:
    bare = [line for line in lines if _BARE_AMOUNT.fullmatch(line.text.strip())]
    others = sorted(line.height for line in lines if line not in bare)
    if not bare or not others:
        return None
    usual = others[len(others) // 2]
    tallest = max(bare, key=lambda line: line.height)
    if tallest.height < usual * STANDS_OUT or sum(l.height == tallest.height for l in bare) > 1:
        return None
    rupees, paise = _BARE_AMOUNT.fullmatch(tallest.text.strip()).groups()
    value = int(rupees.replace(",", "")) * 100 + int((paise or "").ljust(2, "0"))
    return value if 0 < value <= MAX_PAISE else None


# Date. Indian receipts write the day before the month.
_MONTHS = ("jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec")
_MONTH = r"(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*"
# The reader sometimes puts a mark inside the year: "2:026".
_YEAR = r"(20\d\d|2[:.]0\d\d|\d\d)(?!\d)"
_DAY_MONTH_YEAR = re.compile(rf"(?<!\d)(\d{{1,2}})\s*{_MONTH}[\s,.'’]*{_YEAR}", re.IGNORECASE)
_MONTH_DAY_YEAR = re.compile(rf"\b{_MONTH}\.?\s*(\d{{1,2}}),?\s+{_YEAR}", re.IGNORECASE)
_NUMBERS = re.compile(rf"(?<!\d)(\d{{1,2}})[/.-](\d{{1,2}})[/.-]{_YEAR}")
_ISO = re.compile(r"(?<!\d)(20\d\d)-(\d\d)-(\d\d)(?!\d)")
_TIME = re.compile(r"\d{1,2}:\d\d")


def _paid_on(texts: Sequence[str], today: date) -> date | None:
    # The payment's own date is normally the one printed with a time.
    for text in sorted(texts, key=lambda text: _TIME.search(text) is None):
        for year, month, day in _dates(text):
            try:
                found = date(year if year > 99 else 2000 + year, month, day)
            except ValueError:
                continue
            if date(2000, 1, 1) <= found <= today:
                return found
    return None


def _dates(text: str):
    for year, month, day in _ISO.findall(text):
        yield int(year), int(month), int(day)
    for day, month, year in _DAY_MONTH_YEAR.findall(text):
        yield _year(year), _MONTHS.index(month.lower()) + 1, int(day)
    for month, day, year in _MONTH_DAY_YEAR.findall(text):
        yield _year(year), _MONTHS.index(month.lower()) + 1, int(day)
    for day, month, year in _NUMBERS.findall(text):
        yield _year(year), int(month), int(day)


def _year(text: str) -> int:
    return int(re.sub(r"\D", "", text))


# Bank reference. Only a number next to its own label: 12 digits alone could be a phone number.
_REFERENCE_LABEL = re.compile(
    r"\bUTR\b|\bRRN\b|UPI\s*(?:ref|transaction\s*id|txn)|bank\s*ref|(?:IMPS|NEFT|RTGS)\s*ref",
    re.IGNORECASE,
)
_REFERENCE = re.compile(r"(?<![A-Z0-9])(\d{12}|[A-Z]{4}[A-Z0-9]{0,6}\d{6,14})(?![A-Z0-9])")


def _reference(texts: Sequence[str]) -> str | None:
    for n, text in enumerate(texts):
        label = _REFERENCE_LABEL.search(text)
        if not label:
            continue
        for place in (text[label.end() :], *texts[n + 1 : n + 3]):
            if number := _REFERENCE.search(place):
                return number[1]
    return None


def _method(page: str, reference: str | None) -> Literal["UPI", "BANK"]:
    if re.search(r"\bUPI\b", page, re.IGNORECASE):
        return "UPI"
    if re.search(r"\b(IMPS|NEFT|RTGS)\b", page, re.IGNORECASE):
        return "BANK"
    # UPI numbers have 12 digits. PhonePe shows one without the word UPI.
    return "UPI" if reference and reference.isdigit() else "BANK"


# People.
_FROM = re.compile(r"^(?:received from|credited from|paid by|from)\b[\s:]*(.*)$", re.IGNORECASE)
_TO = re.compile(
    r"^(?:paid to|sent to|money sent to|payment to|transferred to|to)\b[\s:]*(.*)$", re.IGNORECASE
)
_RECEIVED = re.compile(
    r"^(?:received from|money received|payment received|credited from)\b", re.IGNORECASE
)


def _people(texts: Sequence[str]) -> tuple[str | None, str | None, bool | None]:
    payer = payee = None
    received = None
    if any(_RECEIVED.match(text) for text in texts):
        received = True
    first: Literal["from", "to"] | None = None
    for n, text in enumerate(texts):
        after = texts[n + 1] if n + 1 < len(texts) else ""
        if match := _FROM.match(text):
            first = first or "from"
            payer = payer or _name(match[1] or after)
        elif match := _TO.match(text):
            first = first or "to"
            payee = payee or _name(match[1] or after)
    if received is None and first == "from":
        received = True
    return payer, payee, received


def _name(text: str) -> str | None:
    """A person's or shop's name, or nothing if the text is an account, an amount or a label."""
    name = re.sub(r"\(.*", "", text).strip(" :,-")
    letters = sum(character.isalpha() for character in name)
    if letters < 2 or re.search(r"[₹@]|\d{4}|X{3}|\*{2}|\bbank\b", name, re.IGNORECASE):
        return None
    return name[:60]
