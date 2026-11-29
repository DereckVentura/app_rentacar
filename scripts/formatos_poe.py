"""Estilos y fuentes compartidos por los documentos académicos de AutoRent."""
from pathlib import Path
import re
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_JUSTIFY, TA_LEFT
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.utils import ImageReader
from reportlab.platypus import Image, KeepTogether, Paragraph, Spacer, TableStyle
import md_a_pdf

ROOT = Path(__file__).resolve().parents[1]
DOCS = ROOT / "docs" / "poe"
OUT = ROOT / "entregables"
TEAM = (
    "Dereck Enrique Ventura Benítez",
    "David Francisco Lovos Argueta",
    "Andersson Wilfredo Vargas Reyes",
    "Edwin David Díaz Acosta",
    "Luis Román Lino Merino",
)
SUBJECT = "Programación Orientada a Eventos"
TEACHER = "Ing. Adolfo Herrera"
DATE = "27 de noviembre de 2026"
FACULTY = "Facultad de Ingeniería y Arquitectura"
DEGREE = "Ingeniería en Desarrollo de Software"

def style(name, size=12, lead=None, font="Times-Roman", **kwargs):
    return ParagraphStyle(name, fontName=font, fontSize=size,
                          leading=lead or size * 1.25, **kwargs)

def styles(ieee=False):
    s = md_a_pdf.crear_estilos()
    size = 10 if ieee else 12
    s["body"] = style("Body", size, 12.2 if ieee else 17,
                      alignment=TA_JUSTIFY, firstLineIndent=10 if ieee else 19,
                      spaceAfter=5 if ieee else 8, allowWidows=0, allowOrphans=0)
    s["h1"] = style("Heading1", 10 if ieee else 14, font="Times-Bold",
                    alignment=TA_CENTER, spaceAfter=8 if ieee else 18,
                    spaceBefore=8 if ieee else 0, keepWithNext=True)
    s["h2"] = style("Heading2", 10 if ieee else 12, font="Times-Italic" if ieee else "Times-Bold",
                    spaceBefore=7 if ieee else 10, spaceAfter=4 if ieee else 6, keepWithNext=True)
    s["h3"] = s["h2"]
    s["h4"] = s["h2"]
    s["li"] = style("List", size, 12.2 if ieee else 16, spaceAfter=3,
                    bulletFontName="Times-Roman", bulletFontSize=size)
    s["cell"] = style("Cell", 8.1 if ieee else 10, 10.3 if ieee else 13)
    s["cellh"] = style("CellHeader", 8.1 if ieee else 10, 10.3 if ieee else 13, "Times-Bold")
    s["caption"] = style("Caption", 8 if ieee else 11, 10 if ieee else 14,
                         "Times-Roman" if ieee else "Times-Italic", spaceAfter=4)
    s["ref"] = style("References", 8 if ieee else 11, 10 if ieee else 15,
                     leftIndent=13 if ieee else 22, firstLineIndent=-13 if ieee else -22,
                     spaceAfter=5 if ieee else 8)
    s["label"] = style("Label", 8.5 if ieee else 11, font="Times-Bold",
                       alignment=TA_CENTER if ieee else TA_LEFT, keepWithNext=True, spaceAfter=2)
    return s

class Conversion(md_a_pdf.Conversor):
    def __init__(self, width, ieee=False):
        self.ieee = ieee
        self.refs = False
        super().__init__(str(DOCS), styles(ieee), width)

    def encabezado(self, nivel, texto):
        if nivel == 1:
            self.refs = texto.casefold() == "referencias"
        upper = texto.upper() if nivel == 1 else texto
        if self.ieee:
            self.story.append(Paragraph(md_a_pdf.inline(upper), self.s[f"h{min(nivel, 4)}"]))
        else:
            super().encabezado(nivel, upper)

    def tabla(self, filas):
        super().tabla(filas)
        self.story[-2].setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#E4EBF4")),
            ("GRID", (0, 0), (-1, -1), 0.35, colors.HexColor("#A6B5C6")),
        ]))

    def imagen(self, alt, ruta):
        self.n_fig += 1
        src = DOCS / ruta
        w, h = ImageReader(str(src)).getSize()
        max_height = 118 if self.ieee else (297 if src.name.startswith("captura-") else 162)
        width = min(self.ancho, max_height*w/h)
        img = Image(str(src), width=width, height=width*h/w)
        if self.ieee:
            parts = [img, Spacer(1, 4), Paragraph(f"Fig. {self.n_fig}. {alt}.", self.s["caption"])]
        else:
            parts = [Paragraph(f"Figura {self.n_fig}", self.s["label"]),
                     Paragraph(alt, self.s["caption"]), img]
        self.story.append(KeepTogether(parts))
        self.story.append(Spacer(1, 10))

    def convert_block(self, source):
        # Each section is converted in order so the references style follows the heading.
        start = len(self.story)
        refs = self.refs
        super().convertir(source)
        for item in self.story[start:]:
            if isinstance(item, Paragraph):
                plain = item.getPlainText()
                if plain == "REFERENCIAS":
                    refs = True
                elif item.style.name == "Heading1":
                    refs = False
                elif refs and item.style.name == "Body":
                    item.style = self.s["ref"]
                elif re.fullmatch(r"Tabla \d+|TABLA [IVXLCDM]+", plain, re.IGNORECASE):
                    item.style = self.s["label"]
        return self.story[start:]
