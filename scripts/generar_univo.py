"""Genera el informe de cátedra con portada UNIVO e índice paginado."""
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import letter
from reportlab.lib.utils import ImageReader
from reportlab.platypus import (BaseDocTemplate, Frame, NextPageTemplate, PageBreak,
                               PageTemplate, Paragraph, Spacer, Table, TableStyle)
from reportlab.platypus.tableofcontents import TableOfContents
from formatos_poe import DATE, DEGREE, DOCS, FACULTY, OUT, SUBJECT, TEACHER, TEAM, Conversion, style

WIDTH, HEIGHT = letter
MARGIN = 63
CONTENT = WIDTH - 2 * MARGIN

def cover(canvas, doc):
    canvas.saveState()
    canvas.setFillColor(colors.HexColor("#1F497D"))
    canvas.rect(0, HEIGHT-48.24, WIDTH, 48.24, fill=1, stroke=0)
    canvas.setFillColor(colors.HexColor("#FFCC00"))
    canvas.rect(0, 0, 77.04, HEIGHT-48.24, fill=1, stroke=0)
    middle = (77.04 + WIDTH) / 2
    logo = ImageReader(str(DOCS / "figuras/logo_univo.png"))
    canvas.drawImage(logo, middle-97.2, 579, 194.4, 141.264, mask="auto")
    canvas.setFillColor(colors.black)

    def text(y, label, bold=False, size=12):
        canvas.setFont("Times-Bold" if bold else "Times-Roman", size)
        canvas.drawCentredString(middle, y, label)

    text(551, FACULTY.upper(), True)
    text(525, DEGREE.upper(), True)
    text(499, "Materia:", True)
    text(476, SUBJECT)
    text(437, "Docente:", True)
    text(413, TEACHER)
    text(373, "Responsables:", True)
    for i, name in enumerate(TEAM):
        text(349-i*23, name)
    text(217, "Actividad:", True)
    text(192, "Informe de proyecto de cátedra", True)
    text(169, "AutoRent · Rent a Car Molina")
    text(126, DATE)
    canvas.restoreState()

def footer(canvas, doc):
    canvas.setFont("Times-Roman", 10)
    canvas.setFillColor(colors.black)
    canvas.drawCentredString(WIDTH/2, 34, str(doc.page))

class Informe(BaseDocTemplate):
    def afterFlowable(self, flowable):
        level = getattr(flowable, "_toc_level", None)
        if level != 0:
            return
        key = flowable._bookmark
        label = flowable.getPlainText()
        self.canv.bookmarkPage(key)
        self.canv.addOutlineEntry(label, key, 0)
        self.notify("TOCEntry", (0, label, self.page, key))

def main():
    OUT.mkdir(parents=True, exist_ok=True)
    doc = Informe(str(OUT / "02_informe_catedra_univo.pdf"), pagesize=letter,
                  title="AutoRent | Informe de proyecto de cátedra", author=", ".join(TEAM),
                  allowSplitting=1)
    frame = Frame(MARGIN, 56, CONTENT, HEIGHT-112, leftPadding=0, rightPadding=0, id="text")
    doc.addPageTemplates([PageTemplate(id="cover", frames=[frame], onPage=cover),
                          PageTemplate(id="normal", frames=[frame], onPage=footer)])
    heading = style("FrontHeading", 14, font="Times-Bold", alignment=TA_CENTER, spaceAfter=20)
    key_style = style("MetadataLabel", 12, 16, "Times-Bold")
    val_style = style("MetadataValue", 12, 16)
    fields = [
        ("ÁREA", "Ingeniería y desarrollo de software"),
        ("LÍNEA", "Sistemas de información y gestión de servicios"),
        ("PROYECTO", "AutoRent · Rent a Car Molina"),
        ("MÓDULO/TEMA", "Programación Orientada a Eventos aplicada a la gestión de alquileres"),
    ]
    table = Table([[Paragraph(k, key_style), Paragraph(v, val_style)] for k,v in fields],
                  colWidths=[134, CONTENT-134])
    table.setStyle(TableStyle([("GRID",(0,0),(-1,-1),0.6,colors.HexColor("#92A3B6")),
                              ("BACKGROUND",(0,0),(0,-1),colors.HexColor("#EAF0F7")),
                              ("VALIGN",(0,0),(-1,-1),"MIDDLE"),
                              ("TOPPADDING",(0,0),(-1,-1),12),
                              ("BOTTOMPADDING",(0,0),(-1,-1),12)]))
    contents = TableOfContents()
    contents.dotsMinLevel = 0
    contents.levelStyles = [style("Contents", 11, 24, "Times-Bold", spaceBefore=3)]
    story = [Spacer(1, 4), NextPageTemplate("normal"), PageBreak(),
             Paragraph("DATOS DEL PROYECTO",heading), table, PageBreak(),
             Paragraph("ÍNDICE",heading), contents, PageBreak()]
    story += Conversion(CONTENT).convert_block((DOCS / "02_informe.md").read_text(encoding="utf-8"))
    doc.multiBuild(story)

if __name__ == "__main__":
    main()
