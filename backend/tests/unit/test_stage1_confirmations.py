from app.schemas.confirmation import PublicConfirmation
from app.services.stage1_confirmations import page


def test_public_confirmation_is_scoped_and_escapes_worker_content():
    html = page(
        PublicConfirmation(
            worker_name="Meena <script>alert(1)</script>",
            work_description="Blouse stitching <img src=x>",
            agreed_amount_paise=150_000,
            reported_received_paise=90_000,
            outstanding_paise=60_000,
            language="en",
        ),
        "opaque-token",
    )
    assert "<script>" not in html
    assert "&lt;script&gt;" in html
    assert "<img src=x>" not in html
    assert "₹1,500.00" in html
    assert "awaiting verification" not in html.lower()
    assert "do not by themselves verify" in html


def test_expired_confirmation_does_not_reveal_claim_details():
    html = page(None, "opaque-token")
    assert "Link unavailable" in html
    assert "₹" not in html
    assert "opaque-token" not in html
