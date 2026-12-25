#!/usr/bin/env python3
"""Regenerate the image assets under frontend/public/.

Why this exists: the case-study photos were committed at full camera
resolution (up to 2134x1600, 1.17 MB combined) and the favicon was a
512x512 / 107 KB PNG, yet the UI renders the photos in ~600 CSS px
cards and the favicon in a 16-32 px slot. Serving the originals cost
bytes the layout never used.

Generates responsive 600w / 900w / 1200w AVIF + WebP variants for /about
case-study cards (issue #166) so mobile clients download ~600w AVIF
instead of a single 1200w WebP.

Run from the repo root:  python frontend/scripts/optimize-assets.py
Requires: pillow >= 12 (pip install pillow)
"""

from pathlib import Path

from PIL import Image

PUBLIC = Path(__file__).resolve().parent.parent / "public"
IMAGES_DIR = PUBLIC / "images"

PHOTO_NAMES = ("final-lecture", "freshman-guide", "peer-support", "resource-sharing")
PHOTO_WIDTHS = (600, 900, 1200)
WEBP_QUALITY = 74
AVIF_QUALITY = 58


def report(path: Path) -> None:
    print(f"  {path.name:30s} {path.stat().st_size:>9,} B")


def find_source(name: str) -> Path:
    """Prefer higher-res original (.jpg/.jpeg/.png) if present, else existing 1200w .webp."""
    for ext in (".jpg", ".jpeg", ".png"):
        candidate = IMAGES_DIR / f"{name}{ext}"
        if candidate.exists():
            return candidate
    return IMAGES_DIR / f"{name}.webp"


def write_variants(name: str, src: Path) -> None:
    with Image.open(src) as orig:
        rgb = orig.convert("RGB")
        for width in PHOTO_WIDTHS:
            if rgb.width > width:
                height = round(rgb.height * width / rgb.width)
                resized = rgb.resize((width, height), Image.LANCZOS)
            else:
                resized = rgb

            suffix = "" if width == 1200 else f"-{width}"
            webp_dst = IMAGES_DIR / f"{name}{suffix}.webp"
            avif_dst = IMAGES_DIR / f"{name}{suffix}.avif"

            # Avoid re-encoding existing 1200w webp onto itself when source is already that webp
            if src.resolve() != webp_dst.resolve():
                resized.save(webp_dst, "WEBP", quality=WEBP_QUALITY, method=6)
            elif width == 1200:
                # Re-encode at target quality to a temp file and replace only if smaller
                tmp = IMAGES_DIR / f".{name}.tmp.webp"
                resized.save(tmp, "WEBP", quality=WEBP_QUALITY, method=6)
                if tmp.stat().st_size < webp_dst.stat().st_size:
                    tmp.replace(webp_dst)
                else:
                    tmp.unlink()

            resized.save(avif_dst, "AVIF", quality=AVIF_QUALITY, speed=4)

    if src.suffix.lower() in (".jpg", ".jpeg", ".png"):
        src.unlink()


def main() -> None:
    print("== photos -> responsive AVIF + WebP (600w / 900w / 1200w) ==")
    for name in PHOTO_NAMES:
        src = find_source(name)
        write_variants(name, src)

    print("\n== result ==")
    totals = {"avif-600": 0, "avif-900": 0, "avif-1200": 0, "webp-600": 0, "webp-900": 0, "webp-1200": 0}
    for p in sorted(IMAGES_DIR.glob("*")):
        if not p.is_file():
            continue
        report(p)
        ext = p.suffix.lstrip(".")
        w = "600" if "-600" in p.stem else "900" if "-900" in p.stem else "1200"
        key = f"{ext}-{w}"
        if key in totals:
            totals[key] += p.stat().st_size

    print("\n== totals (4 photos combined) ==")
    for k, v in totals.items():
        print(f"  {k:12s}: {v / 1024:>6.1f} KB")


if __name__ == "__main__":
    main()
