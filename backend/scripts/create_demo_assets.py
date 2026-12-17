"""Write harmless, watermarked files for phone-based demo uploads."""

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[2] / "demo_assets"


def receipt(name: str, lines: list[str]) -> None:
    image = Image.new("RGB", (1200, 480), "white")
    draw = ImageDraw.Draw(image)
    font = ImageFont.load_default(size=30)
    draw.text((35, 25), "DEMO DATA - NOT A REAL FINANCIAL DOCUMENT", fill="red", font=font)
    for index, line in enumerate(lines):
        draw.text((45, 115 + index * 66), line, fill="black", font=font)
    image.save(ROOT / name)


def main() -> None:
    ROOT.mkdir(parents=True, exist_ok=True)
    receipt("lakshmi-upi-400.png", [
        "Synthetic UPI payment received", "INR 400.00", "UTR: 123456789012",
        "Meena / Lakshmi demo",
    ])
    receipt("kavitha-mismatch-2100.png", [
        "Synthetic UPI payment received", "INR 2100.00", "UTR: 999999999999",
        "Kavitha demo claim comparison",
    ])
    (ROOT / "bank-observation.csv").write_text(
        "date,description,amount,direction,reference\n"
        "2026-12-17,Synthetic Lakshmi payment observation,400.00,CREDIT,123456789012\n"
        "2026-12-17,Synthetic own-account deposit,1200.00,CREDIT,DEMO-DEPOSIT-001\n",
        encoding="utf-8",
    )
    print(f"Synthetic demo assets written to {ROOT}")


if __name__ == "__main__":
    main()
