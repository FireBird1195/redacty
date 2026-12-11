"""
Photo fixtures for the "open a photo" tests. Needs Pillow and pillow-heif.

  python3 scripts/make-photo-fixtures.py

25-card-photo-sideways.jpg  The fake PAN card from assets/, saved lying on its
                            side with an EXIF tag saying "turn 90° to view",
                            the way phone cameras save photos. It also carries
                            a fake GPS position and camera name, which must
                            not reach the PDF.
26-card-photo.heic          The same card as an iPhone-style HEIC photo.
27-payslip-screenshot.png   The fake scanned payslip as a PNG.

Everything in them is made up (see scripts/fixture-values.ts).
"""

from pathlib import Path

from PIL import Image
import pillow_heif

pillow_heif.register_heif_opener()

ROOT = Path(__file__).resolve().parent
OUT = ROOT.parent / "tests" / "fixtures"
card = Image.open(ROOT / "assets" / "fake-id-card.png").convert("RGB")
# Bigger, like a phone photo, with a little margin of "table" around the card.
big = Image.new("RGB", (card.width * 2 + 160, card.height * 2 + 160), (205, 190, 170))
big.paste(card.resize((card.width * 2, card.height * 2), Image.LANCZOS), (80, 80))

# Saved sideways; EXIF orientation 6 means "rotate 90° clockwise to view".
sideways = big.transpose(Image.Transpose.ROTATE_90)
exif = Image.Exif()
exif[0x0112] = 6  # Orientation
exif[0x010F] = "FAKECAM-MAKER"  # Make
exif[0x0110] = "FAKECAM-MODEL-9"  # Model
gps = {1: "N", 2: (18.0, 31.0, 12.34), 3: "E", 4: (73.0, 51.0, 6.78)}
exif[0x8825] = gps
sideways.save(OUT / "25-card-photo-sideways.jpg", quality=90, exif=exif)

big.save(OUT / "26-card-photo.heic", quality=80)

Image.open(ROOT / "assets" / "scanned-payslip.png").convert("RGB").save(OUT / "27-payslip-screenshot.png", optimize=True)

for f in ("25-card-photo-sideways.jpg", "26-card-photo.heic", "27-payslip-screenshot.png"):
    print(f, (OUT / f).stat().st_size // 1024, "KB")
