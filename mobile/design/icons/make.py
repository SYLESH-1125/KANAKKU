"""
Writes src/components/icon-shapes.ts: the icons KANAKKU uses, taken from Google's Material Symbols
(Apache 2.0, already installed for the tab bar). Each gets its line drawing and, under it, the same
outline filled solid, which the app prints in a flat colour a little out of line, like a two-colour
receipt book. Usage: python design/icons/make.py
"""
import json, os
from fontTools.ttLib import TTFont
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.boundsPen import BoundsPen

ICONS = {
    "receipt": "receipt_long", "moneyIn": "south_west", "moneyOut": "north_east", "cash": "payments",
    "gallery": "photo_library", "file": "description", "folder": "folder_open", "camera": "photo_camera",
    "check": "fact_check", "tax": "calculate", "flow": "trending_up", "medal": "workspace_premium",
    "steps": "stairs", "trophy": "emoji_events", "bulb": "lightbulb", "ask": "forum",
    "scan": "document_scanner", "wallet": "account_balance_wallet", "shield": "verified_user",
    "person": "person", "language": "translate", "cloud": "cloud_upload", "link": "hub", "lock": "lock",
    "message": "sms", "call": "call", "bank": "account_balance", "clock": "schedule", "work": "handyman",
    "chart": "bar_chart", "calendar": "calendar_month", "palette": "palette", "tour": "explore",
    "share": "ios_share", "schemes": "volunteer_activism", "passport": "badge", "delete": "delete",
}
MARKS = {
    "back": "arrow_back", "bell": "notifications", "send": "send", "go": "arrow_forward",
    "up": "arrow_upward", "down": "arrow_downward", "tick": "check", "chevron": "chevron_right", "close": "close",
}
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..")
fonts = os.path.join(root, "node_modules", "@expo-google-fonts", "material-symbols")
font = TTFont(os.path.join(fonts, "500Medium", "MaterialSymbols_500Medium.ttf"))
glyphs, cmap, em = font.getGlyphSet(), font.getBestCmap(), font["head"].unitsPerEm
code = {}
for table in font["GSUB"].table.LookupList.Lookup:
    for sub in table.SubTable:
        sub = getattr(sub, "ExtSubTable", sub)
        for first, sets in getattr(sub, "ligatures", {}).items():
            for one in sets:
                code[tuple([first, *one.Component])] = one.LigGlyph
letters = {chr(k): v for k, v in cmap.items() if k < 128}
glyph_of = lambda name: code[tuple(letters[c] for c in name)]
top = font["hhea"].ascent
scale = 24 / em


def contours(glyph):
    pen = DecomposingRecordingPen(glyphs)
    glyphs[glyph].draw(pen)
    found, current = [], []
    for op in pen.value:
        current.append(op)
        if op[0] in ("closePath", "endPath"):
            found.append(current)
            current = []
    return found


def bounds(ops):
    pen = BoundsPen(None)
    for op, args in ops:
        getattr(pen, op)(*args)
    return pen.bounds


def path(list_of_ops):
    pen = SVGPathPen(None, ntos=lambda n: f"{n:.2f}".rstrip("0").rstrip("."))
    turned = TransformPen(pen, (scale, 0, 0, -scale, 0, top * scale))
    for ops in list_of_ops:
        for op, args in ops:
            getattr(turned, op)(*args)
    return pen.getCommands()


def outline(shapes):
    boxes = [bounds(s) for s in shapes]
    inside = lambda a, b: a != b and a[0] >= b[0] and a[1] >= b[1] and a[2] <= b[2] and a[3] <= b[3]
    return [s for s, b in zip(shapes, boxes) if not any(inside(b, other) for other in boxes)]


lines = ["// Written by design/icons/make.py. Shapes from Google Material Symbols, Apache License 2.0.", "", "export const shapes = {"]
for name, source in ICONS.items():
    shapes = contours(glyph_of(source))
    lines.append(f"  {name}: {{\n    line: {json.dumps(path(shapes))},\n    fill: {json.dumps(path(outline(shapes)))},\n  }},")
lines += ["} as const;", "", "export const markShapes = {"]
lines += [f"  {name}: {json.dumps(path(contours(glyph_of(source))))}," for name, source in MARKS.items()]
lines += ["} as const;", ""]
with open(os.path.join(root, "src", "components", "icon-shapes.ts"), "w", encoding="utf8", newline="\n") as out:
    out.write("\n".join(lines))
print(len(ICONS), len(MARKS), "icons", em, top)
