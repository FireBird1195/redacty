"""
Builds scripts/assets/photocopied-id-card-page.png: a scanned A4 page with a
fake PAN-style card that has been photocopied. Fake data only.

Why: real ID cards are often shared as greyscale photocopies with patterned
backgrounds and bilingual labels, which make OCR misread letters. This fixture
reproduces those conditions so the OCR path can be tested against them.
Run: python3 scripts/make-photocopied-card.py
"""
import math
import random
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

random.seed(7)
HERE = Path(__file__).parent
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"


def font(size, bold=False):
    return ImageFont.truetype(BOLD if bold else FONT, size)


# Card at 300 DPI-ish, 85.6 x 54 mm -> 1010 x 640 px.
W, H = 1010, 640
card = Image.new("L", (W, H), 225)
d = ImageDraw.Draw(card)
# Guilloche-like background: wavy lines and concentric rings (like a security print).
for k in range(0, H, 9):
    pts = [(x, k + 6 * math.sin(x / 23 + k / 17)) for x in range(0, W, 6)]
    d.line(pts, fill=185, width=2)
for r in range(20, 420, 11):
    d.ellipse((620 - r, 380 - r, 620 + r, 380 + r), outline=170, width=2)
# Header band.
d.rectangle((0, 0, W, 95), fill=150)
d.text((30, 20), "INCOME TAX DEPARTMENT", font=font(30, True), fill=20)
d.text((640, 20), "GOVT. OF INDIA", font=font(30, True), fill=20)
# Photo placeholder.
d.rectangle((30, 150, 230, 390), fill=120)
d.ellipse((85, 180, 175, 270), fill=60)
d.rectangle((70, 280, 190, 390), fill=60)
# Labels and values. The non-Latin prefix stands in for the Hindi label.
d.text((300, 150), "स्थायी / Permanent Account Number", font=font(24), fill=30)
d.text((300, 185), "ABCPT1234Q", font=font(40, True), fill=10)
d.text((30, 420), "नाम / Name", font=font(22), fill=30)
d.text((30, 450), "ASHA TESTUSER", font=font(32, True), fill=10)
d.text((30, 515), "जन्म की तारीख / Date of Birth", font=font(22), fill=30)
d.text((30, 545), "14/08/1995", font=font(32, True), fill=10)
# A QR-like block of random squares (not a real code).
for y in range(250, 560, 14):
    for x in range(700, 980, 14):
        if random.random() < 0.5:
            d.rectangle((x, y, x + 13, y + 13), fill=20)

# Photocopy: noise, slight blur, contrast loss, then shrink (cards are small on a page).
px = card.load()
for y in range(H):
    for x in range(W):
        px[x, y] = max(0, min(255, px[x, y] + random.randint(-28, 28)))
card = card.filter(ImageFilter.GaussianBlur(1.1))
card = card.point(lambda v: int(60 + v * 0.7))
card = card.resize((W * 45 // 100, H * 45 // 100), Image.BILINEAR)

# Page: A4 at 150 DPI with a few printed lines above the card.
page = Image.new("L", (1240, 1754), 250)
pd = ImageDraw.Draw(page)
y = 120
for line in [
    "Quoting of PAN is mandatory for several transactions (fake sample page).",
    "Possession of more than one PAN is against the law.",
    "The PAN card enclosed contains a QR code.",
]:
    pd.text((90, y), line, font=font(22), fill=40)
    y += 44
page.paste(card, (90, 300))
pd.rectangle((80, 290, 90 + card.width + 10, 310 + card.height), outline=90, width=2)
page = page.rotate(0.6, fillcolor=250, resample=Image.BICUBIC)
page.save(HERE / "assets" / "photocopied-id-card-page.png", optimize=True)
print("wrote", HERE / "assets" / "photocopied-id-card-page.png")
