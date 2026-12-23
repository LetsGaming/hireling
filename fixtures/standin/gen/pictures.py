"""Pictures drawn by program: flat shapes on a tinted ground, the same for the same seed."""

import random
from functools import cache

import pymupdf

SCALE = 1.5
PALETTE = ((0.16, 0.2, 0.26), (0.43, 0.13, 0.14), (0.78, 0.6, 0.25), (0.3, 0.42, 0.4), (0.62, 0.62, 0.58))


@cache
def picture(seed: int, width: float, height: float) -> bytes:
    """A JPEG of a lamp-lit shore: bands of ground, a few posts and one light."""
    rng = random.Random(seed)
    doc = pymupdf.open()
    page = doc.new_page(width=width, height=height)
    ground = rng.choice(PALETTE[:2])
    page.draw_rect(page.rect, color=None, fill=ground)
    for band in range(rng.randint(2, 4)):
        top = height * (0.45 + 0.15 * band + rng.uniform(-0.04, 0.04))
        shade = tuple(min(1, part + 0.07 * (band + 1)) for part in ground)
        page.draw_rect((0, top, width, height), color=None, fill=shade)
    for _ in range(rng.randint(2, 6)):
        x = rng.uniform(0.05, 0.95) * width
        tall = rng.uniform(0.2, 0.55) * height
        page.draw_rect((x, height - tall, x + rng.uniform(2, 6), height), color=None, fill=PALETTE[0])
    centre = (rng.uniform(0.2, 0.8) * width, rng.uniform(0.15, 0.4) * height)
    page.draw_circle(centre, rng.uniform(4, 10), color=None, fill=PALETTE[2])
    pixmap = page.get_pixmap(matrix=pymupdf.Matrix(SCALE, SCALE), alpha=False)
    return pixmap.tobytes("jpeg", jpg_quality=55)
