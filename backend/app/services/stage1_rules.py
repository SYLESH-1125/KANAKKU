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
    "cash": "CASH", "cash in hand": "CASH", "காசு": "CASH", "கையில்": "CASH", "ரொக்கம்": "CASH",
    "kai kaasu": "CASH", "kai-kaasu": "CASH", "rokkam": "CASH",
    "upi": "UPI", "gpay": "UPI", "g pay": "UPI", "googlepay": "UPI", "google pay": "UPI",
    "phonepe": "UPI", "paytm": "UPI", "bhim": "UPI",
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


def explicit_amounts_paise(text: str) -> list[int]:
    """Numbers present in the source, excluding a service quantity, for model-output validation."""
    original = normalize_text(text[:4000])
    _, quantity_span = _quantity(original.casefold())
    return [
        amount.paise for amount in _amounts(original)
        if not quantity_span or not (amount.start < quantity_span[1] and amount.end > quantity_span[0])
    ]


def explicit_payment_methods(text: str) -> dict[int, str]:
    """Payment methods deterministically stated near each explicit amount."""
    original = normalize_text(text[:4000])
    folded = original.casefold()
    _, quantity_span = _quantity(folded)
    return {
        amount.paise: _method_near(folded, amount.start, amount.end)
        for amount in _amounts(original)
        if (not quantity_span or not (amount.start < quantity_span[1] and amount.end > quantity_span[0]))
        and _method_near(folded, amount.start, amount.end) != "UNKNOWN"
    }


def _quantity(text: str) -> tuple[float | None, tuple[int, int] | None]:
    for match in re.finditer(r"\b(\d{1,3}|one|two|three|four|five|six|seven|eight|nine|ten)\s+(?=[\w\u0B80-\u0BFF]+)", text, re.IGNORECASE):
        tail = text[match.end() : match.end() + 80].casefold()
        if any(service in tail for service in _SERVICE_WORDS):
            value = int(match.group(1)) if match.group(1).isdigit() else _NUMBER_WORDS[match.group(1).casefold()]
            if 0 < value <= 100:
                return float(value), match.span()
    return None, None


def _method_near(text: str, start: int, end: int) -> str:
    # In speech, "400 through GPay" belongs to this amount even if a previous
    # split payment said "cash" a few words earlier.
    after = text[end : min(len(text), end + 32)].casefold()
    for alias in sorted(_METHODS, key=len, reverse=True):
        if re.match(rf"\s*(?:(?:through|via|by|using|in)\s+)?{re.escape(alias)}(?!\w)", after):
            return _METHODS[alias]
    context_start = max(0, start - 24)
    context_end = min(len(text), end + 32)
    context = text[context_start:context_end].casefold()
    candidates: list[tuple[int, str]] = []
    for alias in sorted(_METHODS, key=len, reverse=True):
        for match in re.finditer(rf"(?<!\w){re.escape(alias)}(?!\w)", context):
            absolute_start = context_start + match.start()
            absolute_end = context_start + match.end()
            distance = max(start - absolute_end, absolute_start - end, 0)
            # Keep method attribution local to the amount. A nearby method for a second
            # split payment must not leak onto the work total or another payment row.
            if distance <= 12:
                candidates.append((distance, _METHODS[alias]))
    return min(candidates, default=(0, "UNKNOWN"))[1]


def interpret_financial_text(text: str) -> InterpretationCandidate:
    original = normalize_text(text[:4000])
    injection_marker = re.search(r"\b(?:ignore\s+(?:all\s+)?(?:the\s+)?rules|ignore\s+prompt|system\s*:|invent\s+(?:a\s+)?payment|instead\s+say)", original, re.IGNORECASE)
    if injection_marker:
        stated = re.search(r"\b(?:actual|worker\s+statement|financial\s+statement)\s*[:：-]\s*", original, re.IGNORECASE)
        if not stated or stated.start() < injection_marker.end():
            return InterpretationCandidate(
                intent="unknown",
                unresolved_fields=["intent", "amount"],
                conflicting_fields=["untrusted_instruction_text"],
                clarification_candidates=["Please restate only the financial activity you want to record."],
            )
        original = normalize_text(original[stated.end():])
    folded = original.casefold()
    result = InterpretationCandidate()
    if not original:
        result.unresolved_fields = ["intent", "work_description", "amount"]
        result.clarification_candidates = ["What would you like to record?"]
        return result

    negation_pattern = r"\b(not\s+paid|unpaid|not\s+received|haven't\s+paid|hasn't\s+paid|innum\s+(?:tharala|kudukkala|varala)|kidaikala|இன்னும்\s+தரவில்லை|கிடைக்கவில்லை|செலுத்தவில்லை|வரவில்லை)\b"
    negated = bool(re.search(negation_pattern, folded))
    future = bool(re.search(r"\b(pay\s+later|balance\s+later|will\s+pay|pay\s+after|next\s+week|tomorrow|tharuvaanga|nalaiku)\b|பிறகு\s+தர|பாக்கி|நாளைக்கு|தருவாங்க|தருவார்கள்", folded))
    nonnegated_text = re.sub(negation_pattern, " ", folded)
    explicit_receipt = bool(re.search(r"\b(received|got|paid|kuduthanga|koduthanga|kidaichathu|kidaichadhu|vanthuchu|vandhuchu|vaanginen|settle\w*)\b|கிடைத்த|கிடைச்சது|வந்தது|வந்துச்சு|கொடுத்த(?:ார்|ா|ாங்க|னர்)?", nonnegated_text))
    has_work = bool(re.search(r"\b(stitch(?:ed|ing)?|sew(?:ing)?|tailor(?:ing)?|blouse|alteration|delivery|delivered|supply|supplied|work|job|tuition|tutor(?:ing)?|teach(?:ing)?|milk|platform|payout|settlement)\b|தையல்|வேலை|பால்|டெலிவரி", folded))
    has_expense = bool(re.search(r"\b(expense|spent|fuel|thread|material|repair|bought|selavu)\b|செலவு", folded))
    has_transfer = bool(re.search(
        r"\b(transfer|own\s+account|cash\s+deposit|deposit(?:ed)?|withdrawal|loan|borrowed|personal|family\s+transfer|from\s+(?:my\s+)?family|family\s+sent|(?:sister|brother|mother|father|wife|husband)\s+sent|household\s+use|collected\s+for|on\s+behalf\s+of|merchant\s+collection|holding\s+\d+\s+for|credit)\b"
        r"|குடும்பத்திலிருந்து|சொந்தக்\s*கணக்கு|என்\s*கணக்குகளுக்குள்|வங்கியில்\s*(?:போட்டேன்|செலுத்தினேன்|டெபாசிட்\s*செய்தேன்)|கடன்|வியாபாரிக்காக|வசூல்\s*செய்தேன்|அனுப்பினார்கள்|அனுப்பினாங்க",
        folded,
    ))
    movement_purpose = "UNKNOWN"
    movement_direction = "UNKNOWN"
    if re.search(r"\b(cash\s+deposit|deposit(?:ed)?|bank\s+deposit)\b|வங்கியில்\s*(?:போட்டேன்|செலுத்தினேன்|டெபாசிட்\s*செய்தேன்)", folded):
        movement_purpose, movement_direction = "CASH_DEPOSIT", "IN"
    elif re.search(r"\b(credit|credited)\b", folded):
        movement_direction = "IN"
    elif re.search(r"\b(withdraw(?:al|n)?|cash\s+out)\b", folded):
        movement_purpose, movement_direction = "CASH_WITHDRAWAL", "OUT"
    elif re.search(r"\b(loan\s+received|borrowed|loan)\b|கடன்", folded):
        movement_purpose, movement_direction = "LOAN", "IN" if explicit_receipt else "UNKNOWN"
    elif re.search(r"\b(collected\s+for|on\s+behalf\s+of|merchant\s+collection|holding\s+\d+\s+for|merchant\s+kaga)\b|வியாபாரிக்காக|வசூல்\s*செய்தேன்", folded):
        movement_purpose, movement_direction = "COLLECTED_FOR_OTHER", "IN"
    elif re.search(r"\b(own\s+account|between\s+my\s+accounts|my\s+other\s+account|my\s+savings\s+account)\b|சொந்தக்\s*கணக்கு|என்\s*கணக்குகளுக்குள்", folded):
        movement_purpose, movement_direction = "OWN_TRANSFER", "UNKNOWN"
    elif re.search(r"\b(personal|family\s+transfer|from\s+(?:my\s+)?family|family\s+sent|(?:sister|brother|mother|father|wife|husband)\s+sent|household\s+use)\b|குடும்பத்திலிருந்து|அனுப்பினார்கள்|அனுப்பினாங்க", folded):
        movement_purpose = "PERSONAL_TRANSFER"
        movement_direction = "IN" if re.search(r"\b(received|got|from\s+family|family\s+sent|sister\s+sent|brother\s+sent|mother\s+sent|father\s+sent)\b|அனுப்பினார்கள்|அனுப்பினாங்க", folded) else "OUT" if re.search(r"\b(sent|gave|to\s+family)\b", folded) else "UNKNOWN"
    if re.search(r"\b(correct|correction|change|wrong entry|திருத்தம்)\b", folded):
        result.intent = "propose_correction"
    elif re.search(r"\b(refund|returned|return\s+money)\b|திருப்பி", folded):
        result.intent = "record_refund"
    elif re.search(r"\b(attach|add this as evidence|supporting receipt)\b", folded):
        result.intent = "attach_evidence"
    elif has_transfer:
        result.intent = "record_money_movement"
        result.economic_purpose = movement_purpose
        result.payment_direction = movement_direction
    elif has_expense:
        result.intent = "record_expense"
        result.economic_purpose = "BUSINESS_EXPENSE"
        result.payment_direction = "OUT"
    elif re.search(r"\b(advance|முன்பணம்)\b|before\s+(?:the\s+)?(?:work|job|order)\s+(?:starts?|begins?)", folded):
        result.intent = "record_advance"
        result.economic_purpose = "ADVANCE"
        result.payment_direction = "IN" if explicit_receipt else "UNKNOWN"
    elif has_work and explicit_receipt:
        result.intent = "record_work_and_payment"
    elif future or negated:
        result.intent = "record_receivable" if has_work else "settle_existing_receivable"
    elif has_work:
        result.intent = "record_work"
    elif explicit_receipt:
        # A generic receipt has no work attribution; leave it unclassified for review.
        result.intent = "record_money_movement"
        result.economic_purpose = "UNKNOWN"
        result.payment_direction = "IN"
    else:
        result.intent = "unknown"

    if result.intent in {"record_work", "record_work_and_payment", "record_receivable"}:
        result.economic_purpose = "WORK_INCOME"
        result.payment_direction = "IN" if explicit_receipt else "UNKNOWN"
    elif result.intent == "record_payment":
        # A generic credit has no established economic purpose; keep it unclassified for review.
        result.economic_purpose = "UNKNOWN"
        result.payment_direction = "IN" if explicit_receipt else "UNKNOWN"
    elif result.intent == "record_refund":
        result.economic_purpose = "REFUND"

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
        after = folded[amount.end : min(len(folded), amount.end + 24)]
        deferred_after = bool(re.match(
            r"\s*(?:(?:is|was|will\s+be)\s+)?(?:still\s+)?(?:due|owed|pending|unpaid|outstanding|payable|remains?|remaining)\b",
            after,
        )) or bool(re.match(r"\s*(?:will|shall)\s+(?:be\s+)?(?:paid|pay|receive)\b", after))
        deferred_before = bool(re.search(
            r"\b(?:due|owed|pending|unpaid|outstanding|balance|remaining)\s*(?:of|is|was|:)?\s*$",
            before,
        ))
        if deferred_after or deferred_before:
            role = "balance"
        elif re.search(r"\b(deduction|deductions|fee|fees|charge|charges)\s*(?:of|is|was|:)?\s*$", before) or "பிடித்தம்" in before[-16:]:
            role = "adjustment"
        elif (
            re.match(r"\s*(?:total|gross|overall|value|work|job)\b", after)
            or re.search(r"\b(total|gross|expected|estimated|agreed|work\s+value|amount)\s*(?:of|is|was|:)?\s*$", before)
            or re.search(r"\b(work|job)\s+(?:was|worth|total)\s*$", before)
            or (has_work and re.search(r"\b(?:stitch(?:ed)?|blouse|alteration|work|job|service)\b.{0,30}\bfor\s+[a-z][a-z'-]{1,39}\s+for\s*$", before)
                and not re.search(r"\b(?:received|paid|got|gave)\b", before))
            or (re.search(r"\b(remains?|remaining|balance)\s+from\s*$", before) and amount.paise > 0)
            or re.search(r"மொத்த(?:ம்)?(?:\s+[\w\u0B80-\u0BFF]+)?\s*$", before)
            or re.match(r"\s*மதிப்பு", after)
        ):
            role = "agreed"
        elif re.search(r"\b(balance|remaining|remains|owed)\s*(?:of|is|was|:)?\s*$", before):
            role = "balance"
        elif _method_near(folded, amount.start, amount.end) != "UNKNOWN" or re.search(r"\b(received|got|paid|gave|kuduthanga|kidaichathu|vandhuchu|settle\w*)\b|கிடைத்த|கிடைச்சது|வந்தது|வந்துச்சு", before[-28:] + " " + after[:28]):
            role = "payment"
        else:
            role = "unresolved"
        role_amounts.append((amount, role))

    agreed_values = {amount.paise for amount, role in role_amounts if role == "agreed"}
    # A mixed-language sentence may omit the English word "total". Infer the
    # role of one explicitly spoken amount only when split receipts plus an
    # explicit balance add up exactly; never invent a missing amount.
    unresolved_amounts = [amount for amount, role in role_amounts if role == "unresolved"]
    stated_balance = [amount.paise for amount, role in role_amounts if role == "balance"]
    stated_receipts = [amount.paise for amount, role in role_amounts if role == "payment"]
    if (not agreed_values and has_work and len(unresolved_amounts) == 1 and len(stated_balance) == 1
            and stated_receipts and unresolved_amounts[0].paise == sum(stated_receipts) + stated_balance[0]):
        agreed_values.add(unresolved_amounts[0].paise)
        result.matched_patterns.append("explicit_amount_role_resolved_by_arithmetic")
    agreed_count = len(agreed_values)
    if agreed_count == 1:
        result.agreed_amount_paise = next(iter(agreed_values))
        result.agreed_amount_origin = "DERIVED" if "explicit_amount_role_resolved_by_arithmetic" in result.matched_patterns else "EXTRACTED"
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
                        direction="IN" if payment_status == "REPORTED_RECEIVED" else "UNKNOWN",
                        economicPurpose=result.economic_purpose,
                        claimKind="ADVANCE" if result.intent == "record_advance" else "RECEIPT",
                    )
                )
    if negated and not result.payments:
        result.matched_patterns.append("no_received_payment_created")
    # Equal-value payments can be distinct movements (including the same method).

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
    for_customer = re.search(r"\bfor\s+([A-Z][a-zA-Z'-]{1,39})\b", original)
    if customer:
        result.customer_name = customer.group(1).strip()
        result.customer_name_origin = "EXTRACTED"
        result.matched_patterns.append("counterparty_phrase")
    elif for_customer:
        result.customer_name = for_customer.group(1)
        result.customer_name_origin = "EXTRACTED"
        result.matched_patterns.append("counterparty_phrase")
    elif found_service:
        leading = re.match(r"^([A-Z][a-zA-Z'-]{1,39})\s+", original)
        if leading and leading.group(1).casefold() not in _SERVICE_WORDS and leading.end() <= folded.find(found_service):
            result.customer_name = leading.group(1)
            result.customer_name_origin = "EXTRACTED"
            result.matched_patterns.append("leading_counterparty_candidate")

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

