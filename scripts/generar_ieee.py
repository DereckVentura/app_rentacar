"""Genera ambos PDF IEEE de conferencia en dos columnas tamaño Carta."""
from reportlab.lib.enums import TA_JUSTIFY
from reportlab.lib.pagesizes import letter
from reportlab.platypus import (BaseDocTemplate, Frame, FrameBreak, NextPageTemplate,
                               PageBreak, PageTemplate, Paragraph)
from formatos_poe import DOCS, FACULTY, OUT, TEAM, Conversion, style
from md_a_pdf import inline

WIDTH, HEIGHT = letter
MARGIN, GAP = 45, 18
BODY_WIDTH = WIDTH-2*MARGIN
COL = (BODY_WIDTH-GAP)/2

def frames(top):
    return [Frame(MARGIN+i*(COL+GAP), 48, COL, top-48,
                  leftPadding=0, rightPadding=0, topPadding=0, bottomPadding=0,
                  id=f"column-{i}") for i in (0,1)]

def header(title, intro):
    abstract_y = 746 - len(title)*27 - 3*14 - 7
    abstract_blocks = []
    y = abstract_y
    for part in intro.strip().split("\n\n"):
        content = inline(part).replace("<b>", "<b><i>", 1).replace("</b>", "</i></b>", 1)
        paragraph = Paragraph(content, style("Abstract", 9, 11, alignment=TA_JUSTIFY))
        _, h = paragraph.wrap(BODY_WIDTH, 150)
        abstract_blocks.append((paragraph, y-h))
        y -= h+5
    content_top = y-11

    def draw(canvas, doc):
        y = 746
        canvas.setFont("Times-Roman",24)
        for line in title:
            canvas.drawCentredString(WIDTH/2,y,line)
            y -= 27
        canvas.setFont("Times-Roman",10)
        for line in (" · ".join(TEAM[:2]), " · ".join(TEAM[2:]),
                     f"Universidad de Oriente, {FACULTY}, El Salvador"):
            canvas.drawCentredString(WIDTH/2,y-3,line)
            y -= 14
        for paragraph, bottom in abstract_blocks:
            paragraph.drawOn(canvas, MARGIN, bottom)
    return draw, content_top

def generate(source_name, out_name, title):
    intro, source = (DOCS / source_name).read_text(encoding="utf-8").split("\n# ",1)
    source = "# "+source
    doc = BaseDocTemplate(str(OUT/out_name), pagesize=letter,
                          title=" ".join(title), author=", ".join(TEAM))
    cover, top = header(title, intro)
    doc.addPageTemplates([PageTemplate(id="first",frames=frames(top),onPage=cover),
                          PageTemplate(id="body",frames=frames(744))])
    conversion = Conversion(COL,ieee=True)
    story = []
    for n,page in enumerate(source.split("<!-- page -->")):
        if n:
            if n==1:
                story.append(NextPageTemplate("body"))
            story.append(PageBreak())
        for i,column in enumerate(page.split("<!-- column -->")):
            if i:
                story.append(FrameBreak())
            story.extend(conversion.convert_block(column.strip()))
    doc.build(story)

def main():
    OUT.mkdir(parents=True,exist_ok=True)
    generate("01_investigacion.md","01_documento_investigacion_ieee.pdf",
             ("AutoRent: propuesta de gestión de reservas", "para Rent a Car Molina"))
    generate("03_articulo.md","03_articulo_ieee.pdf",
             ("AutoRent: reservas de vehículos con", "programación orientada a eventos"))

if __name__=="__main__":
    main()
