"""
Word fixture for the "open a .docx" tests. Needs python-docx.

  python3 scripts/make-docx-fixture.py

28-word-letter.docx: a two-section letter with fake details (see
scripts/fixture-values.ts) in text, bold, a table, a Hindi label and a
picture, a page break, then a long run of filler so the last section spills
over several pages without a page break in the file (Word decides those
while typing), with a detail at the very end.
"""

from pathlib import Path

from docx import Document
from docx.enum.text import WD_BREAK
from docx.shared import Inches, Pt

ROOT = Path(__file__).resolve().parent
OUT = ROOT.parent / "tests" / "fixtures" / "28-word-letter.docx"

# Same Aadhaar as the PDF fixtures: base digits + Verhoeff check digit.
D = [[0,1,2,3,4,5,6,7,8,9],[1,2,3,4,0,6,7,8,9,5],[2,3,4,0,1,7,8,9,5,6],[3,4,0,1,2,8,9,5,6,7],[4,0,1,2,3,9,5,6,7,8],[5,9,8,7,6,0,4,3,2,1],[6,5,9,8,7,1,0,4,3,2],[7,6,5,9,8,2,1,0,4,3],[8,7,6,5,9,3,2,1,0,4],[9,8,7,6,5,4,3,2,1,0]]
P = [[0,1,2,3,4,5,6,7,8,9],[1,5,7,6,2,8,3,0,9,4],[5,8,0,3,7,9,6,1,4,2],[8,9,1,6,0,4,3,5,2,7],[9,4,5,3,1,2,6,8,7,0],[4,2,8,6,5,7,3,9,0,1],[2,7,9,3,8,0,6,4,1,5],[7,0,4,6,9,1,3,2,5,8]]
INV = [0,4,3,2,1,5,6,7,8,9]


def verhoeff(base: str) -> str:
    c = 0
    for i, ch in enumerate(reversed(base)):
        c = D[c][P[(i + 1) % 8][int(ch)]]
    return str(INV[c])


base = "23456789012"
digits = base + verhoeff(base)
AADHAAR = f"{digits[:4]} {digits[4:8]} {digits[8:]}"

doc = Document()
doc.styles["Normal"].font.name = "Calibri"
doc.styles["Normal"].font.size = Pt(11)
doc.add_heading("Offer letter (fake data)", level=1)
p = doc.add_paragraph("Dear ")
p.add_run("Asha Testuser").bold = True
p.add_run(", we are pleased to offer you the role. Please keep these details private.")
doc.add_paragraph("PAN: ABCPT1234Q")
doc.add_paragraph("Email: asha.testuser@example.com")
t = doc.add_table(rows=3, cols=2)
t.style = "Table Grid"
for row, (k, v) in zip(t.rows, [("Bank account no", "50100123456789"), ("IFSC", "HDFC0001234"), ("Mobile", "+91 98765 43210")]):
    row.cells[0].text = k
    row.cells[1].text = v
doc.add_paragraph("पिता का नाम: Ramesh Testuser")
doc.add_picture(str(ROOT / "assets" / "fake-id-card.png"), width=Inches(2.5))
doc.add_paragraph("Decoy reference: 4111 1111 1111 1112 (not a real card)")
doc.paragraphs[-1].runs[-1].add_break(WD_BREAK.PAGE)
doc.add_paragraph("Card on file: 4111 1111 1111 1111")
for i in range(1, 71):
    doc.add_paragraph(f"Paragraph {i}. This is filler text so the document runs over several pages, the way a long letter does.")
doc.add_paragraph(f"Aadhaar: {AADHAAR}")
doc.save(OUT)
print(OUT.name, OUT.stat().st_size // 1024, "KB", "aadhaar", AADHAAR)
