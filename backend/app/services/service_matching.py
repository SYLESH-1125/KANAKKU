"""Small-catalogue occupation service matching with exact aliases before fuzzy matching."""

import unicodedata
from collections.abc import Sequence
from uuid import UUID


def normalize_alias(value: str) -> str:
    return " ".join(unicodedata.normalize("NFKC", value).casefold().split())


def match_service(
    query: str | None, services: Sequence[tuple[UUID, str, list[str]]]
) -> tuple[UUID | None, str]:
    if not query or not services:
        return None, "NONE"
    normalized = normalize_alias(query)
    exact = {
        service_id
        for service_id, label, aliases in services
        if normalized in {normalize_alias(label), *(normalize_alias(alias) for alias in aliases)}
    }
    if len(exact) == 1:
        return next(iter(exact)), "EXACT"
    if len(exact) > 1:
        return None, "AMBIGUOUS"
    try:
        from rapidfuzz import fuzz, process
    except ImportError:
        return None, "NONE"
    choices: list[tuple[str, UUID]] = []
    for service_id, label, aliases in services:
        choices.extend((normalize_alias(value), service_id) for value in (label, *aliases))
    ranked = process.extract(
        normalized, [value for value, _ in choices], scorer=fuzz.WRatio, limit=len(choices)
    )
    scores: dict[UUID, int] = {}
    for _, score, index in ranked:
        service_id = choices[index][1]
        scores[service_id] = max(scores.get(service_id, 0), score)
    ordered = sorted(scores.items(), key=lambda item: item[1], reverse=True)
    if not ordered or ordered[0][1] < 88:
        return None, "NONE"
    best_id, best_score = ordered[0]
    second_score = ordered[1][1] if len(ordered) > 1 else 0
    if best_score - second_score < 5:
        return None, "AMBIGUOUS"
    return best_id, "FUZZY"
