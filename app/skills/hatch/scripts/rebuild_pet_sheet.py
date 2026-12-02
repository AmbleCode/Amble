"""Rebuild a pet sprite sheet into a valid Amble/petdex atlas with the bundled atlas pipeline.

Usage: python -I rebuild_pet_sheet.py <source image> <out.png> <columns> [rows]

For a sheet an image model drew as one picture: <rows> rows (default 9, in petdex row order) of
<columns> poses on a flat background, with uneven spacing. Row and column gutters are found from
the empty gaps nearest the expected positions, each pose is keyed out and cleaned, then Hermes's
registration (anti-jitter), shared scale, atlas packing and validation produce the 8 x 9 atlas of
192 x 208 cells that Hermes and Amble draw. hermes_atlas.py is Hermes's atlas.py (MIT).
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from PIL import Image  # noqa: E402

import hermes_atlas as atlas  # noqa: E402


def occupancy(sprite, axis):
    """Opaque pixel count per row (axis 1) or column (axis 0), smoothed over three samples."""
    a = sprite.getchannel("A").point(lambda v: 255 if v > 40 else 0)
    # Collapse to one pixel along the other axis: the mean of 0/255 pixels is the opaque share.
    line = a.resize((a.width, 1) if axis == 0 else (1, a.height), Image.BOX)
    raw = [round(v / 255 * (a.height if axis == 0 else a.width)) for v in line.getdata()]
    return [sum(raw[max(0, i - 1): i + 2]) for i in range(len(raw))]


def cut_points(profile, parts, span=None):
    """parts - 1 boundaries: the emptiest position near each expected one, strictly increasing."""
    total = span or len(profile)
    pitch = total / parts
    points = []
    for k in range(1, parts):
        want = round(k * pitch)
        lo = max((points[-1] + 4) if points else 1, want - round(pitch * 0.4))
        hi = min(len(profile) - 1, want + round(pitch * 0.4))
        points.append(min(range(lo, hi + 1), key=lambda y: (profile[y], abs(y - want))))
    return points


def pick(frames, count):
    n = len(frames)
    if n == count:
        return frames
    return [frames[round(i * (n - 1) / max(1, count - 1))] for i in range(count)]


def rebuild(source, out, columns, rows=9):
    sprite = atlas.remove_background(Image.open(source).convert("RGBA"))
    ys = [0, *cut_points(occupancy(sprite, 1), rows), sprite.height]
    # Poses share one column grid, so the gutters come from the whole sheet, not one row.
    xs = [0, *cut_points(occupancy(sprite, 0), columns), sprite.width]
    raw = {}
    for (state, row, count), (top, bottom) in zip(atlas.ROW_SPECS, zip(ys, ys[1:])):
        band = sprite.crop((0, top, sprite.width, bottom))
        # Poses as separate connected subjects, when every pose can be found. Rows whose effects
        # (flames, wings, speed lines) fuse the poses fall back to the shared column grid.
        frames = atlas._component_crops(band, columns) or [
            atlas._clean_slot(band.crop((l, 0, r, band.height))) for l, r in zip(xs, xs[1:])
        ]
        raw[state] = pick(frames, count)
    sheet = atlas.compose_atlas(atlas.normalize_cells(raw))
    report = atlas.validate_atlas(sheet)
    sheet.save(out, optimize=True)
    return report


if __name__ == "__main__":
    report = rebuild(sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4]) if len(sys.argv) > 4 else 9)
    print(report)
    sys.exit(0 if report["ok"] else 1)
