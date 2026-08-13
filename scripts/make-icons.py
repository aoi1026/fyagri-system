#!/usr/bin/env python3
"""
Generate the PWA icon set.

The manifest referenced icon-192/icon-512 that were never created, so
"Add to Home Screen" produced a broken tile on both iOS and Android — which
matters here because the field app is meant to be installed on a worker's own
phone and launched from the home screen, not opened from a browser tab.

Drawn with Pillow rather than shipped as binary blobs so the mark stays
editable and reviewable in the repo.

  python3 scripts/make-icons.py
"""

from PIL import Image, ImageDraw

BRAND = (21, 128, 61)        # --color-brand-700, matches manifest theme_color
LEAF = (134, 239, 172)       # --color-brand-300
STEM = (220, 252, 231)       # --color-brand-100
OUT = "public"


def rounded_bg(size: int, radius_ratio: float, fill) -> Image.Image:
    """Square canvas with a rounded-rect background, supersampled 4x."""
    ss = 4
    img = Image.new("RGBA", (size * ss, size * ss), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle(
        [0, 0, size * ss - 1, size * ss - 1],
        radius=int(size * ss * radius_ratio),
        fill=fill,
    )
    return img


def draw_sprout(img: Image.Image, size: int) -> None:
    """A two-leaf sprout on a stem — the same mark used in the app header."""
    ss = 4
    d = ImageDraw.Draw(img)
    cx = size * ss / 2
    base = size * ss * 0.80
    # The stem stops where the leaves attach. Running it past them left a bare
    # spike above the sprout that read as a stray mark rather than a plant.
    top = size * ss * 0.40

    d.line(
        [(cx, base), (cx, top)],
        fill=STEM,
        width=int(size * ss * 0.05),
    )
    # Round the cap so the stem terminates into the leaves instead of a hard edge.
    r = size * ss * 0.025
    d.ellipse([cx - r, top - r, cx + r, top + r], fill=STEM)

    # Leaves: mirrored ellipses springing from the stem tip, the right one
    # slightly higher so the mark is not rigidly symmetrical.
    lw = size * ss * 0.30
    lh = size * ss * 0.185

    for sign in (-1, 1):
        leaf = Image.new("RGBA", (int(lw), int(lh)), (0, 0, 0, 0))
        ImageDraw.Draw(leaf).ellipse([0, 0, lw - 1, lh - 1], fill=LEAF)
        leaf = leaf.rotate(30 * sign, expand=True, resample=Image.BICUBIC)
        x = cx - leaf.width * (0.90 if sign < 0 else 0.10)
        y = size * ss * (0.40 if sign < 0 else 0.30)
        img.alpha_composite(leaf, (int(x), int(y)))


def build(size: int, radius_ratio: float, path: str, bg=BRAND) -> None:
    img = rounded_bg(size, radius_ratio, bg)
    draw_sprout(img, size)
    img = img.resize((size, size), Image.LANCZOS)
    img.save(path, "PNG", optimize=True)
    print(f"  wrote {path} ({size}x{size})")


if __name__ == "__main__":
    # Standard icons: rounded square, matching the platform's own app tiles.
    build(192, 0.22, f"{OUT}/icon-192.png")
    build(512, 0.22, f"{OUT}/icon-512.png")

    # Maskable: Android crops to a circle, so the mark must sit inside the
    # inner 80% "safe zone". A full-bleed square background guarantees no
    # transparent corners show after cropping.
    build(512, 0.0, f"{OUT}/icon-maskable-512.png")

    # iOS ignores the manifest and uses apple-touch-icon; it also composites
    # onto white, so no transparency and no rounding (iOS rounds it itself).
    build(180, 0.0, f"{OUT}/apple-touch-icon.png")
