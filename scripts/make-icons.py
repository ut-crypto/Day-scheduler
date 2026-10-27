"""Generate PWA icons (run once: python3 scripts/make-icons.py)."""
from PIL import Image, ImageDraw

SEGMENTS = [  # (start_hour, end_hour, color)
    (0, 7, (41, 182, 246)),
    (7, 8, (245, 166, 35)),
    (8, 15, (229, 57, 80)),
    (15, 16, (245, 166, 35)),
    (16, 19, (216, 27, 96)),
    (19, 20, (66, 165, 245)),
    (20, 22, (123, 63, 191)),
]


def draw(size, pad_ratio):
    scale = 4
    s = size * scale
    img = Image.new('RGB', (s, s), (244, 245, 247))
    d = ImageDraw.Draw(img)
    pad = int(s * pad_ratio)
    box = [pad, pad, s - pad, s - pad]
    d.ellipse(box, fill=(176, 180, 188))
    for a, b, color in SEGMENTS:
        d.pieslice(box, start=a * 15 - 90, end=b * 15 - 90, fill=color)
    inner = int((s - 2 * pad) * 0.22)
    c = s // 2
    d.ellipse([c - inner, c - inner, c + inner, c + inner], fill=(255, 255, 255))
    return img.resize((size, size), Image.LANCZOS)


draw(512, 0.08).save('public/icons/icon-512.png')
draw(192, 0.08).save('public/icons/icon-192.png')
draw(180, 0.1).save('public/icons/apple-touch-icon.png')
draw(512, 0.2).save('public/icons/icon-maskable-512.png')
