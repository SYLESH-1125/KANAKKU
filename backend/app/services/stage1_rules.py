"""Bounded, deterministic interpretation of short worker financial statements.

This produces reviewable candidates only. It does not save, verify or calculate financial claims.
"""

import re
import unicodedata
from dataclasses import dataclass

from app.schemas.interpretation import InterpretationCandidate, PaymentCandidate

_NUMBER_WORDS = {
    "zero": 0, "one": 1, "two": 2, "three": 3, "four": 4, "five": 5,
    "six": 6, "seven": 7, "eight": 8, "nine": 9, "ten": 10, "eleven": 11,
    "twelve": 12, "thirteen": 13, "fourteen": 14, "fifteen": 15, "sixteen": 16,
    "seventeen": 17, "eighteen": 18, "nineteen": 19, "twenty": 20, "thirty": 30,
    "forty": 40, "fifty": 50, "sixty": 60, "seventy": 70, "eighty": 80,
    "ninety": 90,
    "பூஜ்ஜியம்": 0, "ஒன்று": 1, "ஒரு": 1, "இரண்டு": 2, "மூன்று": 3,
    "நான்கு": 4, "ஐந்து": 5, "ஆறு": 6, "ஏழு": 7, "எட்டு": 8, "ஒன்பது": 9,
    "பத்து": 10, "பதினைந்து": 15, "இருபது": 20, "முப்பது": 30, "நாற்பது": 40,
    "ஐம்பது": 50, "அறுபது": 60, "எழுபது": 70, "எண்பது": 80, "தொண்ணூறு": 90,
    "நூறு": 100, "நூற்று": 100, "ஐநூறு": 500, "ஐந்நூறு": 500,
    "இருநூறு": 200, "முந்நூறு": 300, "நானூறு": 400, "அறுநூறு": 600,
    "எழுநூறு": 700, "எண்ணூறு": 800, "தொள்ளாயிரம்": 900,
    "ஆயிரம்": 1000, "ஆயிரத்து": 1000,
    "hundred": 100, "thousand": 1000, "lakh": 100000,
}
_WORD_RE = re.compile(
    r"(?<!\w)(?:" + "|".join(sorted((re.escape(word) for word in _NUMBER_WORDS), key=len, reverse=True)) + r")(?!\w)",
    re.IGNORECASE,
)
_NUMERIC_RE = re.compile(r"(?<![\w/])(?:₹\s*)?(\d{1,3}(?:,\d{2,3})+|\d{1,7})(?:\.(\d{1,2}))?(?![\w/])")
_METHODS = {
    "cash": "CASH", "காசு": "CASH", "கையில்": "CASH", "ரொக்கம்": "CASH", "kai kaasu": "CASH",
    "upi": "UPI", "gpay": "UPI", "google pay": "UPI", "phonepe": "UPI", "paytm": "UPI", "bhim": "UPI",
    "bank": "BANK", "neft": "BANK", "imps": "BANK", "rtgs": "BANK",
}
_SERVICE_WORDS = {
    "blouse", "blouses", "blouse stitching", "ravikkai", "ராவிக்கை", "ரவிக்கை",
    "alteration", "alterations", "delivery", "milk", "tuition", "தையல்", "பால்",
}


def normalize_text(value: str) -> str:
    return re.sub(r"\s+", " ", unicodedata.normalize("NFKC", value)).strip()


def _word_value(words: list[str]) -> int | None:
    total = 0
    group = 0
    any_number = False
    for word in words:
        value = _NUMBER_WORDS.get(word.casefold())
        if value is None:
            return None
        any_number = True
        if value == 100:
            group = max(group, 1) * 100
        elif value in (1000, 100000):
            total += max(group, 1) * value
            group = 0
        else:
            group += value
    result = total + group
    return result if any_number and result > 0 else None


@dataclass(frozen=True)
class _Amount:
    start: int
    end: int
    paise: int
    text: str


def _amounts(text: str) -> list[_Amount]:
    found: list[_Amount] = []
    occupied: list[tuple[int, int]] = []
    for match in _NUMERIC_RE.finditer(text):
        whole = int(match.group(1).replace(",", ""))
        cents = (match.group(2) or "").ljust(2, "0")
        value = whole * 100 + int(cents or "0")
        if 0 < value <= 1_00_00_000 * 100:
            found.append(_Amount(match.start(), match.end(), value, match.group(0)))
            occupied.append(match.span())

    tokens = list(_WORD_RE.finditer(text))
    index = 0
    while index < len(tokens):
        start_index = index
        words = [tokens[index].group(0)]
        end = tokens[index].end()
        index += 1
        while index < len(tokens) and index - start_index < 6:
            gap = text[end : tokens[index].start()]
            if not re.fullmatch(r"[\s-]*", gap):
                break
            words.append(tokens[index].group(0))
            end = tokens[index].end()
            index += 1
        value = _word_value(words)
        start = tokens[start_index].start()
        if value and not any(start < right and end > left for left, right in occupied):
            found.append(_Amount(start, end, value * 100, text[start:end]))
        if index == start_index + 1:
            continue
    return sorted(found, key=lambda amount: amount.start)


def _quantity(text: str) -> tuple[float | None, tuple[int, int] | None]:
    for match in re.finditer(r"\b(\d{1,3}|one|two|three|four|five|six|seven|eight|nine|ten)\s+(?=[\w\u0B80-\u0BFF]+)", text, re.IGNORECASE):
        tail = text[match.end() : match.end() + 80].casefold()
        if any(service in tail for service in _SERVICE_WORDS):
            value = int(match.group(1)) if match.group(1).isdigit() else _NUMBER_WORDS[match.group(1).casefold()]
            if 0 < value <= 100:
                return float(value), match.span()
    return None, None


def _method_near(text: str, start: int, end: int) -> str:
    context_start = max(0, start - 24)
    context_end = min(len(text), end + 32)
    context = text[context_start:context_end].casefold()
    candidates: list[tuple[int, str]] = []
    for alias in sorted(_METHODS, key=len, reverse=True):
        for match in re.finditer(rf"(?<!\w){re.escape(alias)}(?!\w)", context):
            absolute_start = context_start + match.start()
            absolute_end = context_start + match.end()
            distance = max(start - absolute_end, absolute_start - end, 0)
            candidates.append((distance, _METHODS[alias]))
    return min(candidates, default=(0, "UNKNOWN"))[1]


def interpret_financial_text(text: str) -> InterpretationCandidate:
    original = normalize_text(text[:4000])
    folded = original.casefold()
    result = InterpretationCandidate()
    if not original:
        result.unresolved_fields = ["intent", "work_description", "amount"]
        result.clarification_candidates = ["What would you like to record?"]
        return result

    negation_pattern = r"\b(not\s+paid|unpaid|not\s+received|haven't\s+paid|hasn't\s+paid|இன்னும்\s+தரவில்லை|கிடைக்கவில்லை|செலுத்தவில்லை)\b"
    negated = bool(re.search(negation_pattern, folded))
    future = bool(re.search(r"\b(pay\s+later|balance\s+later|will\s+pay|next\s+week|பிறகு\s+தர|பாக்கி)\b", folded))
    nonnegated_text = re.sub(negation_pattern, " ", folded)
    explicit_receipt = bool(re.search(r"\b(received|got|paid)\b|கிடைத்த|வந்தது|கொடுத்தார்", nonnegated_text))
    has_work = bool(re.search(r"\b(stitch|stitched|blouse|alteration|delivery|delivered|supply|supplied|work|job|tuition|milk)\b|தையல்|வேலை|பால்", folded))
    has_expense = bool(re.search(r"\b(expense|spent|fuel|thread|material|repair|bought)\b|செலவு", folded))
    has_transfer = bool(re.search(r"\b(transfer|own\s+account|cash\s+deposit|deposit(?:ed)?|withdrawal|loan\s+received|personal)\b", folded))
    if re.search(r"\b(correct|correction|change|wrong entry|திருத்தம்)\b", folded):
        result.intent = "propose_correction"
    elif re.search(r"\b(refund|returned money|திருப்பி)\b", folded):
        result.intent = "record_refund"
    elif re.search(r"\b(attach|add this as evidence|supporting receipt)\b", folded):
        result.intent = "attach_evidence"
    elif has_transfer:
        result.intent = "record_money_movement"
    elif has_expense:
        result.intent = "record_expense"
    elif re.search(r"\b(advance|முன்பணம்)\b", folded):
        result.intent = "record_advance"
    elif has_work and explicit_receipt:
        result.intent = "record_work_and_payment"
    elif future or negated:
        result.intent = "record_receivable" if has_work else "settle_existing_receivable"
    elif has_work:
        result.intent = "record_work"
    elif explicit_receipt:
        result.intent = "record_payment"
    else:
        result.intent = "unknown"

    if has_work:
        result.matched_patterns.append("work_activity")
    if explicit_receipt:
        result.matched_patterns.append("receipt_language")
    if future:
        result.matched_patterns.append("deferred_payment_language")
    if negated:
        result.matched_patterns.append("payment_negation")

    quantity, quantity_span = _quantity(folded)
    if quantity is not None:
        result.quantity = quantity
        result.quantity_origin = "EXTRACTED"
        result.matched_patterns.append("service_quantity")

    amounts = [amount for amount in _amounts(original) if not quantity_span or not (amount.start < quantity_span[1] and amount.end > quantity_span[0])]
    role_amounts: list[tuple[_Amount, str]] = []
    for amount in amounts:
        before = folded[max(0, amount.start - 36) : amount.start]
        if re.search(r"\b(total|agreed|work\s+value|amount)\s*(?:of|is|was|:)?\s*$", before) or re.search(r"மொத்தம்\s*$", before):
            role = "agreed"
        elif re.search(r"\b(balance|remaining|owed)\s*(?:of|is|was|:)?\s*$", before):
            role = "balance"
        elif _method_near(folded, amount.start, amount.end) != "UNKNOWN" or re.search(r"\b(received|got|paid|gave)\b|கிடைத்த|வந்தது", before[-28:]):
            role = "payment"
        else:
            role = "unresolved"
        role_amounts.append((amount, role))

    agreed_values = {amount.paise for amount, role in role_amounts if role == "agreed"}
    agreed_count = len(agreed_values)
    if agreed_count == 1:
        result.agreed_amount_paise = next(iter(agreed_values))
        result.agreed_amount_origin = "EXTRACTED"
        result.matched_patterns.append("agreed_amount")
    elif len(agreed_values) > 1:
        result.conflicting_fields.append("agreed_amount")

    payment_amounts = [(amount, role) for amount, role in role_amounts if role == "payment"]
    if result.intent not in {"record_money_movement", "record_expense", "record_refund", "record_receivable"}:
        for amount, _ in payment_amounts:
            nearby = folded[max(0, amount.start - 16) : min(len(folded), amount.end + 16)]
            if not re.search(negation_pattern, nearby):
                pending = bool(re.search(r"\b(pending|awaiting|failed|not\s+gone)\b", nearby))
                payment_status = (
                    "FAILED" if "failed" in nearby else
                    "PENDING" if pending else
                    "REPORTED_RECEIVED" if explicit_receipt else "UNKNOWN"
                )
                result.payments.append(
                    PaymentCandidate(
                        amountPaise=amount.paise,
                        paymentMethod=_method_near(folded, amount.start, amount.end),
                        status=payment_status,
                    )
                )
    if negated and not result.payments:
        result.matched_patterns.append("no_received_payment_created")
    if len({payment.amount_paise for payment in result.payments}) != len(result.payments):
        result.conflicting_fields.append("duplicate_amount_roles")

    service_aliases = sorted(_SERVICE_WORDS, key=len, reverse=True)
    found_service = next((alias for alias in service_aliases if alias in folded), None)
    if found_service:
        result.work_description = found_service
        result.matched_patterns.append("service_alias")

    # Preserve a candidate name only when explicitly introduced by a payer phrase.
    customer = re.search(
        r"\b(?:from|customer)\s+([A-Z][\w'-]*(?:\s+[A-Z][\w'-]*){0,2})",
        original,
        re.IGNORECASE,
    )
    if customer:
        result.customer_name = customer.group(1).strip()
        result.customer_name_origin = "EXTRACTED"
        result.matched_patterns.append("counterparty_phrase")

    due = re.search(r"\b(next\s+week|tomorrow|later|after\s+\w+)\b|பிறகு", folded)
    if due:
        result.due_date_phrase = due.group(0)
        result.due_date_origin = "EXTRACTED"
        result.matched_patterns.append("due_date_expression")
        result.unresolved_fields.append("due_date")

    if agreed_count == 0 and has_work:
        result.unresolved_fields.append("agreed_amount")
    if has_work and not found_service:
        result.unresolved_fields.append("service")
    if not result.customer_name and has_work:
        result.unresolved_fields.append("customer")
    if result.intent == "unknown":
        result.unresolved_fields.append("intent")
    if agreed_count and result.payments:
        agreed_amount = result.agreed_amount_paise
        received = sum(
            payment.amount_paise for payment in result.payments if payment.status == "REPORTED_RECEIVED"
        )
        if agreed_amount is not None and received > agreed_amount:
            result.conflicting_fields.append("received_exceeds_agreed")
            result.clarification_candidates.append("Reported payments exceed the agreed work value. Which amount should be corrected?")
    if result.intent == "settle_existing_receivable":
        result.clarification_candidates.append("Which existing unpaid work should this payment settle?")
    if result.intent == "record_receivable":
        result.clarification_candidates.append("Is any amount already received for this work?")
    if result.intent == "unknown" and not result.clarification_candidates:
        result.clarification_candidates.append("What happened, and what money was actually received?")
    return result

