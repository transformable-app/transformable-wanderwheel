#!/usr/bin/env python3
"""Generate Wanderwheel App Store marketing artwork from the real icon and screenshots.

Run from the repository root with:
  python3 appstore-assets/scripts/generate.py
"""

from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parents[1]
REPO = ROOT.parent
ICON_SRC = REPO / "apps/mobile/assets/icon.png"
TODAY_SCREEN = ROOT / "iPhone/01-today.png"
ITINERARY_SCREEN = ROOT / "iPhone/02-itinerary.png"

# Wanderwheel light palette (apps/mobile/src/theme/tokens.ts)
PAPER = (252, 248, 238)       # #fcf8ee
HERO = (255, 223, 171)        # #ffdfab
RUST = (168, 63, 33)          # #a83f21
SUN = (239, 128, 57)          # #ef8039
RULE = (223, 214, 196)        # #dfd6c4
DIM = (113, 103, 85)          # #716755
INK = (44, 53, 43)            # #2c352b
ATLAS_GREEN = (40, 97, 68)    # #286144
BEZEL = (22, 28, 22)
BEZEL_EDGE = (182, 172, 154)

FONT_DIR = Path("/System/Library/Fonts/Supplemental")


def load_font(size: int, serif: bool = False, bold: bool = False) -> ImageFont.FreeTypeFont:
    if serif:
        candidates = ["Georgia Bold.ttf", "Georgia.ttf"] if bold else ["Georgia.ttf"]
    else:
        candidates = ["Arial Bold.ttf", "Arial.ttf"] if bold else ["Arial.ttf"]
    for name in candidates:
        path = FONT_DIR / name
        if path.exists():
            return ImageFont.truetype(str(path), size)
    return ImageFont.load_default()


def fit(im: Image.Image, box: tuple[int, int]) -> Image.Image:
    copy = im.copy()
    copy.thumbnail(box, Image.Resampling.LANCZOS)
    return copy


def paste_rounded_icon(canvas: Image.Image, icon: Image.Image, x: int, y: int, size: int) -> None:
    resized = icon.resize((size, size), Image.Resampling.LANCZOS)
    radius = round(size * 0.22)

    shadow = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    sd = ImageDraw.Draw(shadow)
    sd.rounded_rectangle(
        (x, y + round(size * 0.03), x + size, y + size + round(size * 0.03)),
        radius=radius,
        fill=(44, 53, 43, 38),
    )
    shadow = shadow.filter(ImageFilter.GaussianBlur(round(size * 0.045)))
    composited = Image.alpha_composite(canvas.convert("RGBA"), shadow)
    canvas.paste(composited.convert("RGB"))

    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, size, size), radius=radius, fill=255)
    canvas.paste(resized, (x, y), mask)


def place_phone(canvas: Image.Image, screen_img: Image.Image, center_x: int, top_y: int, max_w: int, max_h: int) -> None:
    inset = round(max_h * 0.011)
    screen = fit(screen_img, (max_w - inset * 2, max_h - inset * 2))
    frame_w = screen.width + inset * 2
    frame_h = screen.height + inset * 2
    x = center_x - frame_w // 2
    y = top_y + (max_h - frame_h) // 2

    outer_radius = round(frame_w * 0.105)
    screen_radius = max(16, outer_radius - inset)

    shadow = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    sd = ImageDraw.Draw(shadow)
    sd.rounded_rectangle(
        (x + round(frame_w * 0.012), y + round(frame_h * 0.016),
         x + frame_w + round(frame_w * 0.012), y + frame_h + round(frame_h * 0.016)),
        radius=outer_radius,
        fill=(44, 53, 43, 52),
    )
    shadow = shadow.filter(ImageFilter.GaussianBlur(round(frame_w * 0.04)))
    composited = Image.alpha_composite(canvas.convert("RGBA"), shadow)
    canvas.paste(composited.convert("RGB"))

    d = ImageDraw.Draw(canvas)
    d.rounded_rectangle(
        (x, y, x + frame_w, y + frame_h),
        radius=outer_radius,
        fill=BEZEL,
        outline=BEZEL_EDGE,
        width=max(4, round(frame_w * 0.0055)),
    )

    sx = x + inset
    sy = y + inset
    mask = Image.new("L", screen.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, *screen.size), radius=screen_radius, fill=255)
    canvas.paste(screen, (sx, sy), mask)


def add_warm_glow(canvas: Image.Image, cx: int, cy: int, rx: int, ry: int) -> Image.Image:
    glow = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse((cx - rx, cy - ry, cx + rx, cy + ry), fill=(*HERO, 100))
    glow = glow.filter(ImageFilter.GaussianBlur(round(min(rx, ry) * 0.28)))
    return Image.alpha_composite(canvas.convert("RGBA"), glow).convert("RGB")


def render_graphic(
    name: str,
    size: tuple[int, int],
    screen_path: Path,
    headline: tuple[str, str],
    subtitle: tuple[str, str],
    icon: Image.Image,
) -> None:
    if not screen_path.is_file():
        raise FileNotFoundError(f"Required app screenshot missing: {screen_path}")
    screen = Image.open(screen_path).convert("RGB")

    w, h = size
    s = w / 5244.0
    canvas = Image.new("RGB", size, PAPER)
    canvas = add_warm_glow(
        canvas,
        cx=round(w * 0.77),
        cy=round(h * 0.50),
        rx=round(w * 0.24),
        ry=round(h * 0.52),
    )
    d = ImageDraw.Draw(canvas)

    if w > 4000:
        margin_x = 310
        eyebrow_y = 250
        eyebrow_size = 58
        dot_r = 24
        title_y = 660
        title_size = 225
        line_gap = 270
        sub_y = 1310
        sub_size = 76
        sub_gap = 108
        icon_y = 1830
        icon_size = 520
        phone_cx = 3980
        phone_top = 240
        phone_max_w = 1200
        phone_max_h = 2470
    else:
        margin_x = 220
        eyebrow_y = 175
        eyebrow_size = 50
        dot_r = 21
        title_y = 500
        title_size = 172
        line_gap = 210
        sub_y = 1015
        sub_size = 60
        sub_gap = 86
        icon_y = 1430
        icon_size = 400
        phone_cx = 2960
        phone_top = 230
        phone_max_w = 1000
        phone_max_h = 2100

    # Eyebrow mark + app name
    dot_cy = eyebrow_y + round(eyebrow_size * 0.54)
    d.ellipse((margin_x, dot_cy - dot_r, margin_x + dot_r * 2, dot_cy + dot_r), fill=RUST)
    d.text(
        (margin_x + dot_r * 2 + round(34 * s), eyebrow_y),
        "WANDERWHEEL",
        font=load_font(eyebrow_size, bold=True),
        fill=INK,
    )

    # Display headline in Wanderwheel Georgia serif
    head_font = load_font(title_size, serif=True, bold=True)
    d.text((margin_x, title_y), headline[0], font=head_font, fill=INK)
    d.text((margin_x, title_y + line_gap), headline[1], font=head_font, fill=RUST)

    # Subtitle
    sub_font = load_font(sub_size)
    d.text((margin_x + 8, sub_y), subtitle[0], font=sub_font, fill=DIM)
    d.text((margin_x + 8, sub_y + sub_gap), subtitle[1], font=sub_font, fill=DIM)

    # App icon
    paste_rounded_icon(canvas, icon, margin_x + 8, icon_y, icon_size)

    # Framed live app screen
    place_phone(canvas, screen, phone_cx, phone_top, phone_max_w, phone_max_h)

    canvas.save(ROOT / name, format="PNG", optimize=True)


def main() -> None:
    if not ICON_SRC.is_file():
        raise FileNotFoundError(f"Required icon missing: {ICON_SRC}")

    icon = Image.open(ICON_SRC).convert("RGB").resize((1024, 1024), Image.Resampling.LANCZOS)
    icon.save(ROOT / "Wanderwheel-1024.png", format="PNG", optimize=True)

    render_graphic(
        name="Header.png",
        size=(5244, 2950),
        screen_path=TODAY_SCREEN,
        headline=("Make room", "for the journey."),
        subtitle=("Plan your stops, explore along the way,", "and keep your trip stories together."),
        icon=icon,
    )

    render_graphic(
        name="Search Results.png",
        size=(3840, 2560),
        screen_path=ITINERARY_SCREEN,
        headline=("Plan your stops.", "Keep your stories."),
        subtitle=("Daily itineraries, route maps, and local picks.", "Ready on the road or offline."),
        icon=icon,
    )

    for path in sorted(ROOT.glob("*.png")):
        with Image.open(path) as im:
            im.verify()
        with Image.open(path) as im:
            print(path.name, im.size, im.mode)


if __name__ == "__main__":
    main()
