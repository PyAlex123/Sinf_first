"""Makes the presentation of this folder and its PDF (stage 11, P3).

Written by python-pptx and turned into PDF by LibreOffice, not by the platform's own code, so the
reader and the rules are checked against a file they did not make themselves:
`python3 make.py` (needs python-pptx; `soffice` for the PDF).

urok.pptx — ten slides of a lesson about the keyboard: a title, a goal, theory, a question with
three answers, pairs, a practice with numbered steps, more theory, a reflection, homework, thanks.
One slide has a picture.
"""
import io
import struct
import subprocess
import zlib

from pptx import Presentation
from pptx.util import Inches


def png(width, height, rgb):
    """A plain one-colour PNG, written by hand: no imaging library is needed."""
    raw = b"".join(b"\x00" + bytes(rgb) * width for _ in range(height))

    def chunk(kind, data):
        body = kind + data
        return struct.pack(">I", len(data)) + body + struct.pack(">I", zlib.crc32(body) & 0xFFFFFFFF)

    head = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", head) + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b"")


SLIDES = [
    ("Клавиатура", ["3 класс"]),
    ("Цель урока", ["Узнаем, зачем нужны клавиши Enter и Shift", "Научимся печатать большую букву"]),
    ("Клавиша Enter", ["Enter начинает новую строку."]),
    ("Какая клавиша начинает новую строку?", ["Пробел", "Enter", "Shift"]),
    ("Клавиши и их дело", ["Enter — новая строка", "Пробел — пропуск между словами", "Shift — большая буква"]),
    ("Практическая работа", ["1. Открой Блокнот", "2. Поставь курсор", "3. Напечатай слово"]),
    ("Ещё одна клавиша", ["Shift делает букву большой."]),
    ("Рефлексия", ["Сегодня я узнал…"]),
    ("Домашнее задание", ["Покажи родителям клавишу Enter."]),
    ("Спасибо за внимание!", []),
]

prs = Presentation()
for i, (title, lines) in enumerate(SLIDES):
    layout = prs.slide_layouts[0 if i == 0 else 1]
    slide = prs.slides.add_slide(layout)
    slide.shapes.title.text = title
    body = slide.placeholders[1].text_frame
    body.text = lines[0] if lines else ""
    for line in lines[1:]:
        body.add_paragraph().text = line
    if i == 2:
        slide.shapes.add_picture(io.BytesIO(png(320, 180, (30, 99, 214))), Inches(5.5), Inches(4), Inches(3))
prs.save("urok.pptx")
subprocess.run(["soffice", "--headless", "--convert-to", "pdf", "urok.pptx"], check=True, capture_output=True)
print("made urok.pptx and urok.pdf")
