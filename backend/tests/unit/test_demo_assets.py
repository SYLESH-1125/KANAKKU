"""The files presenters upload must remain readable by the real local OCR stack."""

from datetime import date
from pathlib import Path

from app.ingestion.documents.receipt_file import read_lines
from app.ingestion.documents.receipt_parser import parse_receipt

ASSETS = Path(__file__).resolve().parents[3] / "demo_assets"


def test_watermarked_demo_receipts_extract_expected_amounts() -> None:
    for name, amount, reference in (
        ("lakshmi-upi-400.png", 40_000, "123456789012"),
        ("kavitha-mismatch-2100.png", 210_000, "999999999999"),
    ):
        reading = parse_receipt(read_lines((ASSETS / name).read_bytes()), today=date(2026, 12, 18))
        assert reading.amount_paise == amount
        assert reading.reference == reference
        assert reading.outcome == "SUCCESS"
