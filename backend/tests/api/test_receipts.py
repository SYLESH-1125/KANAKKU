import io

import pytest
from PIL import Image, ImageDraw, ImageFont

URL = "/api/v1/receipts/read"


def draw(*lines: str, kind: str = "PNG") -> bytes:
    image = Image.new("RGB", (900, 120 + 110 * len(lines)), "white")
    pen = ImageDraw.Draw(image)
    for n, line in enumerate(lines):
        size = 90 if line.startswith("Rs") else 40
        pen.text((60, 60 + 110 * n), line, font=ImageFont.load_default(size), fill="black")
    out = io.BytesIO()
    image.save(out, kind)
    return out.getvalue()


RECEIPT = (
    "Received from Lakshmi",
    "Rs 500",
    "Payment Successful",
    "13 Dec 2025, 10:05 am",
    "UPI Ref No: 534712345678",
)


@pytest.mark.parametrize("kind", ["PNG", "JPEG", "WEBP", "PDF"])
def test_reads_a_receipt_picture_or_pdf(client, kind):
    reply = client.post(URL, content=draw(*RECEIPT, kind=kind))
    assert reply.status_code == 200
    assert reply.json() == {
        "amountPaise": 50000,
        "paidOn": "2025-12-13",
        "reference": "534712345678",
        "outcome": "SUCCESS",
        "method": "UPI",
        "received": True,
        "payer": "Lakshmi",
        "payee": None,
    }
    assert reply.headers["cache-control"] == "no-store"


@pytest.mark.parametrize(
    "body",
    [
        b"",
        b"hello",
        b"<svg onload=alert(1)>",
        b"\x89PNG\r\n\x1a\nbroken",
        b"%PDF-1.7 broken",
        b"GIF89a",
    ],
)
def test_refuses_anything_that_is_not_a_readable_picture_or_pdf(client, body):
    reply = client.post(URL, content=body, headers={"content-type": "image/png"})
    assert reply.status_code == 422
    assert reply.json()["error"]["code"] == "UNREADABLE_FILE"


def test_refuses_a_small_file_that_opens_into_a_huge_picture(client):
    out = io.BytesIO()
    Image.new("1", (12000, 12000)).save(out, "PNG")
    assert client.post(URL, content=out.getvalue()).status_code == 422


def test_refuses_a_file_over_the_size_limit(client):
    assert client.post(URL, content=b"\x89PNG" + b"0" * 10_500_000).status_code == 413


def test_a_long_statement_is_not_treated_as_one_receipt(client):
    pages = [Image.new("RGB", (200, 200), "white") for _ in range(5)]
    out = io.BytesIO()
    pages[0].save(out, "PDF", save_all=True, append_images=pages[1:])
    reply = client.post(URL, content=out.getvalue())
    assert reply.status_code == 422
    assert reply.json()["error"]["code"] == "TOO_MANY_PAGES"
