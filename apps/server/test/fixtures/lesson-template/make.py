"""Makes the two filled lesson templates of this folder (stage 11, T3).

They are written by python-docx and openpyxl, not by the platform's own writers, so the reader is
checked against files it did not make itself: `python3 make.py` (needs python-docx and openpyxl).

- urok.xlsx — a tidy lesson: a title row above the headings, lines inside cells, minutes as numbers.
- urok.docx — a teacher's own table: a cover table first, the columns in another order, a cell with
  Shift+Enter line breaks, and three things to remark on (an unknown stage, an unknown block, pairs
  with one pair).
"""
from docx import Document
from docx.enum.text import WD_BREAK
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font

wb = Workbook()
ws = wb.active
ws.title = "Урок"
ws.append(["Урок информатики, 3 класс. Тема: мышь"])
ws.append(["Этап", "Минуты", "Блок", "Заголовок или вопрос", "Содержание"])
rows = [
    ["Цель", 3, "Слайд", "Цель урока", "- Узнаем, что умеет мышь\n- Научимся щёлкать и перетаскивать"],
    ["Теория", 12, "Слайд", "Мышь", "Мышь двигает указатель по экрану."],
    [None, None, "Вопрос", "Сколько кнопок у мыши?", "одна\n+две\nпять"],
    ["Практика", 20, "Пары", "Что делает кнопка?", "Левая = выбирает\nПравая = открывает меню"],
    [None, None, "Порядок", "Как перетащить значок", "Наведи указатель\nНажми и держи\nВеди мышь\nОтпусти"],
    ["Рефлексия", 7, "Светофор", None, None],
    [None, None, "Облако слов", "Какой была мышь?", None],
    ["Итоги", 3, "Слайд", "Молодцы!", None],
]
for row in rows:
    ws.append(row)
for cell in ws[2]:
    cell.font = Font(bold=True)
for row in ws.iter_rows(min_row=3):
    for cell in row:
        cell.alignment = Alignment(wrap_text=True, vertical="top")
wb.save("urok.xlsx")

doc = Document()
doc.add_heading("План урока", level=1)
cover = doc.add_table(rows=2, cols=2)
cover.cell(0, 0).text = "Школа"
cover.cell(0, 1).text = "№ 5"
cover.cell(1, 0).text = "Учитель"
cover.cell(1, 1).text = "Каримова Н."
doc.add_paragraph("Ход урока:")
plan = [
    ["Вид блока", "Этап урока", "Время", "Содержание", "Заголовок"],
    ["Слайд", "Организационный момент", "2 мин", "Здравствуйте, ребята!", "Приветствие"],
    ["Слайд", "Актуализация знаний", "", "Что мы знаем о клавиатуре?", "Вспомним"],
    ["Группы", "Закрепление", "20", ["Буквы: А, Б, В", "Цифры: 1, 2, 3"], "Разложи клавиши"],
    ["Пары", "", "", "Enter = новая строка", ""],
    ["Ребус", "", "", "к л а в и ш а", "Отгадай"],
    ["Найди ошибку", "", "", "BREAKS", ""],
    ["Предложение", "Рефлексия", "5", "", "Сегодня я узнал…"],
]
table = doc.add_table(rows=len(plan), cols=5)
table.style = "Table Grid"
for r, row in enumerate(plan):
    for c, value in enumerate(row):
        cell = table.cell(r, c)
        if value == "BREAKS":
            # One paragraph, lines parted by Shift+Enter.
            run = cell.paragraphs[0].add_run("Пробел ставит пропуск")
            run.add_break(WD_BREAK.LINE)
            run2 = cell.paragraphs[0].add_run("!Enter стирает букву")
            run2.add_break(WD_BREAK.LINE)
            cell.paragraphs[0].add_run("Shift делает букву большой")
        elif isinstance(value, list):
            cell.text = value[0]
            for line in value[1:]:
                cell.add_paragraph(line)
        else:
            cell.text = value
doc.save("urok.docx")
print("made urok.xlsx and urok.docx")
