"""Draws the app icons and the opening picture: the KANAKKU bars. Run from mobile/ after a change."""
from pathlib import Path
from PIL import Image, ImageDraw

OUT = Path(__file__).parent.parent / "assets/images"
TOP, BOTTOM, LIME = (78, 140, 251), (31, 95, 224), (196, 234, 70)

def gradient(size, a, b):
    strip = Image.new("RGB", (1, size))
    for y in range(size):
        strip.putpixel((0, y), tuple(round(p + (q - p) * y / size) for p, q in zip(a, b)))
    return strip.resize((size, size)).convert("RGBA")

def bars(size, share, colours):
    """Three rising bars, `share` of the picture wide, centred."""
    big = size * 4
    image = Image.new("RGBA", (big, big))
    draw = ImageDraw.Draw(image)
    unit = big * share / 22
    left, bottom = (big - 22 * unit) / 2, (big + 22 * unit) / 2
    for i, (height, colour) in enumerate(zip((10, 16, 22), colours)):
        x = left + i * 8 * unit
        draw.rounded_rectangle((x, bottom - height * unit, x + 6 * unit, bottom), 2 * unit, fill=colour)
    return image.resize((size, size), Image.LANCZOS)

white = (255, 255, 255)
for name, size in [(p.name, Image.open(p).size[0]) for p in OUT.glob("*.png")]:
    if name == "icon.png":
        picture = Image.alpha_composite(gradient(size, TOP, BOTTOM), bars(size, 0.5, (white, LIME, white))).convert("RGB")
    elif name == "android-icon-background.png":
        picture = gradient(size, TOP, BOTTOM).convert("RGB")
    elif name == "android-icon-foreground.png":
        # Android may cut the outer third away, so the bars stay well inside.
        picture = bars(size, 0.36, (white, LIME, white))
    elif name == "android-icon-monochrome.png":
        picture = bars(size, 0.36, (white,) * 3)
    else:
        picture = bars(size, 0.9, (white, LIME, white))
    picture.save(OUT / name)
    print(name, size)
