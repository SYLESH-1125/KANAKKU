from uuid import uuid4

from app.services.service_matching import match_service


def test_exact_worker_alias_matches_configured_service():
    service_id = uuid4()
    matched, kind = match_service("Ravikkai", [(service_id, "Blouse stitching", ["ravikkai"])])
    assert (matched, kind) == (service_id, "EXACT")


def test_duplicate_exact_alias_is_left_for_worker_to_choose():
    first, second = uuid4(), uuid4()
    matched, kind = match_service(
        "milk", [(first, "Morning milk", ["milk"]), (second, "Evening milk", ["milk"])]
    )
    assert matched is None
    assert kind == "AMBIGUOUS"


def test_nonmatching_catalogue_does_not_invent_service():
    matched, kind = match_service("unknown service", [(uuid4(), "Blouse stitching", ["ravikkai"])])
    assert matched is None
    assert kind == "NONE"
