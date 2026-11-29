#!/usr/bin/env python3
"""
md_a_pdf.py - Convierte un documento Markdown en un PDF con formato academico
profesional usando ReportLab.

Incluye: portada con datos de identificacion (IEEE 1063), tabla de contenidos
numerada con enlaces, encabezados, listas, tablas, bloques de codigo, imagenes
con pie de figura, citas, pie de pagina con numeracion.

Uso:
    python md_a_pdf.py entrada.md -o salida.pdf \
        --titulo "Manual de Usuario" --subtitulo "Modulo de Rentas" \
        --version-doc 1.0 --version-sw 1.0.0 --fecha 2026-11-27 \
        --autor "Nombre Apellido" --organizacion "Universidad"

Dependencias: reportlab (obligatoria). matplotlib solo se usa para localizar la
fuente DejaVu Sans (acentos y simbolos); si no esta, se usa Helvetica.

Sintaxis Markdown soportada:
    # H1 (nueva pagina), ## H2, ### H3, #### H4
    parrafos, **negrita**, *cursiva*, `codigo`, [texto](url)
    listas con - o * (con sangria para anidar) y listas numeradas 1.
    - [ ] / - [x] casillas de verificacion
    tablas con | y fila separadora |---|---|
    ``` bloques de codigo ```
    ![Descripcion](ruta/imagen.png)  -> Figura numerada
    > cita o nota
    --- linea horizontal
El frontmatter YAML (--- ... ---) al inicio del archivo se ignora.
"""

import argparse
import os
import re
import sys
import textwrap
from datetime import date

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_JUSTIFY, TA_LEFT
from reportlab.lib.pagesizes import A4, letter
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import cm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (
    BaseDocTemplate,
    Frame,
    HRFlowable,
    Image,
    KeepTogether,
    NextPageTemplate,
    PageBreak,
    PageTemplate,
    Paragraph,
    Preformatted,
    Spacer,
    Table,
    TableStyle,
)
from reportlab.platypus.tableofcontents import TableOfContents

ACCENT = colors.HexColor("#1F3A5F")
LIGHT = colors.HexColor("#EEF2F7")
GRID = colors.HexColor("#B8C2CF")


# ----------------------------------------------------------------- fuentes
def registrar_fuentes():
    """Registra DejaVu Sans si esta disponible; devuelve (normal, negrita, cursiva, mono)."""
    try:
        import matplotlib

        base = os.path.join(matplotlib.get_data_path(), "fonts", "ttf")
        archivos = {
            "DV": "DejaVuSans.ttf",
            "DV-B": "DejaVuSans-Bold.ttf",
            "DV-I": "DejaVuSans-Oblique.ttf",
            "DV-BI": "DejaVuSans-BoldOblique.ttf",
            "DV-M": "DejaVuSansMono.ttf",
        }
        for nombre, archivo in archivos.items():
            pdfmetrics.registerFont(TTFont(nombre, os.path.join(base, archivo)))
        pdfmetrics.registerFontFamily(
            "DV", normal="DV", bold="DV-B", italic="DV-I", boldItalic="DV-BI"
        )
        return "DV", "DV-B", "DV-I", "DV-M"
    except Exception:
        return "Helvetica", "Helvetica-Bold", "Helvetica-Oblique", "Courier"


F_NORMAL, F_BOLD, F_ITALIC, F_MONO = registrar_fuentes()


# ----------------------------------------------------------------- estilos
def crear_estilos():
    s = {}
    s["body"] = ParagraphStyle(
        "body", fontName=F_NORMAL, fontSize=10, leading=14.5,
        alignment=TA_JUSTIFY, spaceAfter=6,
    )
    s["h1"] = ParagraphStyle(
        "Heading1", fontName=F_BOLD, fontSize=18, leading=22,
        textColor=ACCENT, spaceBefore=0, spaceAfter=12,
    )
    s["h2"] = ParagraphStyle(
        "Heading2", fontName=F_BOLD, fontSize=13.5, leading=17,
        textColor=ACCENT, spaceBefore=14, spaceAfter=6,
    )
    s["h3"] = ParagraphStyle(
        "Heading3", fontName=F_BOLD, fontSize=11.5, leading=15,
        textColor=colors.black, spaceBefore=10, spaceAfter=4,
    )
    s["h4"] = ParagraphStyle(
        "Heading4", fontName=F_BOLD, fontSize=10, leading=14,
        textColor=colors.HexColor("#444444"), spaceBefore=8, spaceAfter=3,
    )
    s["li"] = ParagraphStyle(
        "li", parent=s["body"], alignment=TA_LEFT, spaceAfter=2,
        bulletFontName=F_NORMAL, bulletFontSize=10,
    )
    s["cell"] = ParagraphStyle(
        "cell", fontName=F_NORMAL, fontSize=8.6, leading=11.5, alignment=TA_LEFT,
    )
    s["cellh"] = ParagraphStyle(
        "cellh", parent=s["cell"], fontName=F_BOLD, textColor=colors.white,
    )
    s["quote"] = ParagraphStyle(
        "quote", parent=s["body"], fontName=F_ITALIC, leftIndent=14,
        backColor=LIGHT, borderPadding=(6, 6, 6, 8), spaceBefore=4,
        spaceAfter=10, alignment=TA_LEFT,
    )
    s["code"] = ParagraphStyle(
        "code", fontName=F_MONO, fontSize=8, leading=10.5,
        backColor=colors.HexColor("#F4F4F4"), borderPadding=6,
        leftIndent=6, rightIndent=6, spaceBefore=4, spaceAfter=10,
    )
    s["caption"] = ParagraphStyle(
        "caption", fontName=F_ITALIC, fontSize=8.8, leading=11,
        alignment=TA_CENTER, textColor=colors.HexColor("#444444"), spaceAfter=10,
    )
    s["cover_title"] = ParagraphStyle(
        "cover_title", fontName=F_BOLD, fontSize=30, leading=36,
        alignment=TA_CENTER, textColor=ACCENT, spaceAfter=10,
    )
    s["cover_sub"] = ParagraphStyle(
        "cover_sub", fontName=F_NORMAL, fontSize=15, leading=20,
        alignment=TA_CENTER, textColor=colors.HexColor("#444444"), spaceAfter=30,
    )
    s["cover_meta_k"] = ParagraphStyle(
        "cover_meta_k", fontName=F_BOLD, fontSize=10.5, leading=14,
    )
    s["cover_meta_v"] = ParagraphStyle(
        "cover_meta_v", fontName=F_NORMAL, fontSize=10.5, leading=14,
    )
    s["toc_title"] = ParagraphStyle(
        "toc_title", fontName=F_BOLD, fontSize=18, leading=22,
        textColor=ACCENT, spaceAfter=14,
    )
    return s


# ------------------------------------------------------------ inline Markdown
def esc(t):
    return t.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def inline(texto):
    """Convierte negrita, cursiva, codigo y enlaces a marcado de ReportLab."""
    partes = re.split(r"(`[^`]+`)", texto)
    salida = []
    for p in partes:
        if len(p) > 1 and p.startswith("`") and p.endswith("`"):
            salida.append(f'<font face="{F_MONO}" size="8.6" color="#9A2A2A">{esc(p[1:-1])}</font>')
            continue
        p = esc(p)
        p = re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", p)
        p = re.sub(r"(?<![\*\w])\*(?!\s)(.+?)(?<!\s)\*(?![\*\w])", r"<i>\1</i>", p)
        p = re.sub(
            r"\[([^\]]+)\]\((https?://[^)\s]+)\)",
            r'<link href="\2" color="#1F5FBF"><u>\1</u></link>',
            p,
        )
        salida.append(p)
    r = "".join(salida)
    r = r.replace("[ ]", "\u2610").replace("[x]", "\u2611").replace("[X]", "\u2611")
    return r


# ------------------------------------------------------------------ documento
class Documento(BaseDocTemplate):
    def __init__(self, filename, meta, pagesize, **kw):
        super().__init__(filename, pagesize=pagesize, **kw)
        self.meta = meta
        w, h = pagesize
        m = 2.3 * cm
        frame = Frame(m, 2.2 * cm, w - 2 * m, h - m - 2.2 * cm, id="f")
        cover_frame = Frame(m, 2 * cm, w - 2 * m, h - 4 * cm, id="c")
        self.addPageTemplates([
            PageTemplate(id="cover", frames=[cover_frame], onPage=self._cover),
            PageTemplate(id="normal", frames=[frame], onPage=self._pie),
        ])

    def _cover(self, canv, doc):
        w, h = doc.pagesize
        canv.saveState()
        canv.setFillColor(ACCENT)
        canv.rect(0, h - 1.4 * cm, w, 1.4 * cm, stroke=0, fill=1)
        canv.rect(0, 0, w, 0.9 * cm, stroke=0, fill=1)
        canv.restoreState()

    def _pie(self, canv, doc):
        w, h = doc.pagesize
        canv.saveState()
        canv.setStrokeColor(GRID)
        canv.line(2.3 * cm, 1.8 * cm, w - 2.3 * cm, 1.8 * cm)
        canv.setFont(F_NORMAL, 8)
        canv.setFillColor(colors.HexColor("#555555"))
        pie = self.meta["titulo"]
        if self.meta.get("version_doc"):
            pie += f"  |  v{self.meta['version_doc']}"
        canv.drawString(2.3 * cm, 1.3 * cm, pie)
        canv.drawRightString(w - 2.3 * cm, 1.3 * cm, f"P\u00e1gina {doc.page}")
        canv.restoreState()

    def afterFlowable(self, flowable):
        nivel = getattr(flowable, "_toc_level", None)
        if nivel is not None:
            texto = flowable.getPlainText()
            clave = flowable._bookmark
            self.canv.bookmarkPage(clave)
            self.canv.addOutlineEntry(texto, clave, level=nivel, closed=False)
            self.notify("TOCEntry", (nivel, texto, self.page, clave))


# ---------------------------------------------------------------- conversion
class Conversor:
    def __init__(self, base_dir, estilos, ancho_util):
        self.base_dir = base_dir
        self.s = estilos
        self.ancho = ancho_util
        self.story = []
        self.n_fig = 0
        self.n_h = 0
        self.primer_h1 = True
        self.ultimo_nivel = -1

    # -- encabezados
    def encabezado(self, nivel, texto):
        if nivel == 1 and not self.primer_h1:
            self.story.append(PageBreak())
        if nivel == 1:
            self.primer_h1 = False
        p = Paragraph(inline(texto), self.s[f"h{min(nivel, 4)}"])
        if nivel <= 3:
            self.n_h += 1
            # ReportLab no permite saltar niveles en el esquema (p. ej. 1 -> 3)
            efectivo = min(nivel - 1, self.ultimo_nivel + 1)
            self.ultimo_nivel = efectivo
            p._toc_level = efectivo
            p._bookmark = f"h{self.n_h}"
        self.story.append(p)

    # -- listas
    def item_lista(self, sangria, marca, texto):
        nivel = sangria // 2
        izq = 16 + nivel * 14
        estilo = ParagraphStyle(
            f"li{nivel}", parent=self.s["li"], leftIndent=izq, bulletIndent=izq - 12,
        )
        self.story.append(Paragraph(inline(texto), estilo, bulletText=marca))

    # -- tablas
    def tabla(self, filas):
        cab = [c.strip() for c in filas[0].strip().strip("|").split("|")]
        cuerpo = []
        for f in filas[2:]:
            celdas = [c.strip() for c in f.strip().strip("|").split("|")]
            celdas += [""] * (len(cab) - len(celdas))
            cuerpo.append(celdas[: len(cab)])
        datos = [[Paragraph(inline(c), self.s["cellh"]) for c in cab]]
        for fila in cuerpo:
            datos.append([Paragraph(inline(c), self.s["cell"]) for c in fila])
        # anchos proporcionales al contenido (con minimo)
        largos = [max(len(re.sub(r"[*`]", "", r[i])) for r in [cab] + cuerpo) for i in range(len(cab))]
        pesos = [min(max(l, 6), 45) for l in largos]
        total = sum(pesos)
        anchos = [self.ancho * p / total for p in pesos]
        t = Table(datos, colWidths=anchos, repeatRows=1)
        estilo = [
            ("BACKGROUND", (0, 0), (-1, 0), ACCENT),
            ("GRID", (0, 0), (-1, -1), 0.4, GRID),
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ("LEFTPADDING", (0, 0), (-1, -1), 4),
            ("RIGHTPADDING", (0, 0), (-1, -1), 4),
            ("TOPPADDING", (0, 0), (-1, -1), 3),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
        ]
        for i in range(2, len(datos), 2):
            estilo.append(("BACKGROUND", (0, i), (-1, i), LIGHT))
        t.setStyle(TableStyle(estilo))
        self.story.append(t)
        self.story.append(Spacer(1, 8))

    # -- codigo
    def codigo(self, lineas):
        ajustadas = []
        for l in lineas:
            ajustadas.extend(textwrap.wrap(l, 95, replace_whitespace=False, drop_whitespace=False) or [""])
        self.story.append(Preformatted("\n".join(ajustadas), self.s["code"]))

    # -- imagen
    def imagen(self, alt, ruta):
        ruta_abs = ruta if os.path.isabs(ruta) else os.path.join(self.base_dir, ruta)
        self.n_fig += 1
        pie = Paragraph(f"Figura {self.n_fig}. {inline(alt)}", self.s["caption"])
        if not os.path.exists(ruta_abs):
            aviso = Paragraph(
                f"<i>[Imagen no encontrada: {esc(ruta)}]</i>", self.s["caption"]
            )
            self.story.append(KeepTogether([aviso, pie]))
            return
        from reportlab.lib.utils import ImageReader

        iw, ih = ImageReader(ruta_abs).getSize()
        ancho = min(self.ancho, iw * 0.75)
        alto = ancho * ih / iw
        tope = 16 * cm
        if alto > tope:
            alto = tope
            ancho = alto * iw / ih
        self.story.append(KeepTogether([Image(ruta_abs, width=ancho, height=alto), Spacer(1, 4), pie]))

    # -- recorrido principal
    def convertir(self, texto):
        lineas = texto.splitlines()
        if lineas and lineas[0].strip() == "---":
            for i in range(1, len(lineas)):
                if lineas[i].strip() == "---":
                    lineas = lineas[i + 1:]
                    break
        i = 0
        parrafo = []

        def volcar():
            if parrafo:
                self.story.append(Paragraph(inline(" ".join(parrafo)), self.s["body"]))
                parrafo.clear()

        while i < len(lineas):
            linea = lineas[i].rstrip()
            sin = linea.strip()

            if sin.startswith("```"):
                volcar()
                bloque = []
                i += 1
                while i < len(lineas) and not lineas[i].strip().startswith("```"):
                    bloque.append(lineas[i].rstrip("\n"))
                    i += 1
                self.codigo(bloque)
                i += 1
                continue

            if not sin:
                volcar()
                i += 1
                continue

            m = re.match(r"^(#{1,6})\s+(.*)$", sin)
            if m:
                volcar()
                self.encabezado(len(m.group(1)), m.group(2).strip())
                i += 1
                continue

            if re.match(r"^(-{3,}|\*{3,}|_{3,})$", sin):
                volcar()
                self.story.append(HRFlowable(width="100%", color=GRID, spaceBefore=6, spaceAfter=6))
                i += 1
                continue

            m = re.match(r"^!\[([^\]]*)\]\(([^)]+)\)$", sin)
            if m:
                volcar()
                self.imagen(m.group(1), m.group(2).strip())
                i += 1
                continue

            if sin.startswith("|") and i + 1 < len(lineas) and re.match(
                r"^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?$", lineas[i + 1].strip()
            ):
                volcar()
                filas = []
                while i < len(lineas) and lineas[i].strip().startswith("|"):
                    filas.append(lineas[i])
                    i += 1
                self.tabla(filas)
                continue

            if sin.startswith(">"):
                volcar()
                cita = []
                while i < len(lineas) and lineas[i].strip().startswith(">"):
                    cita.append(lineas[i].strip().lstrip(">").strip())
                    i += 1
                self.story.append(Paragraph(inline(" ".join(cita)), self.s["quote"]))
                continue

            m = re.match(r"^(\s*)([-*+])\s+(.*)$", linea)
            if m:
                volcar()
                texto_item = m.group(3)
                marca = "\u2022"
                cb = re.match(r"^\[( |x|X)\]\s+(.*)$", texto_item)
                if cb:
                    marca = "\u2611" if cb.group(1).lower() == "x" else "\u2610"
                    texto_item = cb.group(2)
                self.item_lista(len(m.group(1)), marca, texto_item)
                i += 1
                continue

            m = re.match(r"^(\s*)(\d+)[.)]\s+(.*)$", linea)
            if m:
                volcar()
                self.item_lista(len(m.group(1)), f"{m.group(2)}.", m.group(3))
                i += 1
                continue

            parrafo.append(sin)
            i += 1

        volcar()
        return self.story


# ----------------------------------------------------------------------- main
def construir(args):
    with open(args.entrada, encoding="utf-8") as f:
        texto = f.read()

    titulo = args.titulo
    if not titulo:
        m = re.search(r"^#\s+(.+)$", texto, re.M)
        titulo = m.group(1).strip() if m else os.path.splitext(os.path.basename(args.entrada))[0]

    meta = {
        "titulo": titulo,
        "subtitulo": args.subtitulo,
        "version_doc": args.version_doc,
        "version_sw": args.version_sw,
        "fecha": args.fecha or date.today().isoformat(),
        "autor": args.autor,
        "organizacion": args.organizacion,
    }

    pagesize = letter if args.papel == "letter" else A4
    salida = args.salida or os.path.splitext(args.entrada)[0] + ".pdf"
    doc = Documento(
        salida, meta, pagesize, title=titulo, author=args.autor or "",
        subject=args.subtitulo or "", creator="md_a_pdf.py",
    )
    estilos = crear_estilos()
    ancho_util = pagesize[0] - 2 * 2.3 * cm

    # portada (IEEE 1063: informacion de identificacion)
    story = [Spacer(1, 5.5 * cm), Paragraph(inline(titulo), estilos["cover_title"])]
    if args.subtitulo:
        story.append(Paragraph(inline(args.subtitulo), estilos["cover_sub"]))
    else:
        story.append(Spacer(1, 30))
    filas = []
    for k, v in [
        ("Versi\u00f3n del documento", meta["version_doc"]),
        ("Versi\u00f3n del software", meta["version_sw"]),
        ("Fecha", meta["fecha"]),
        ("Autor(es)", meta["autor"]),
        ("Organizaci\u00f3n", meta["organizacion"]),
    ]:
        if v:
            filas.append([Paragraph(k, estilos["cover_meta_k"]), Paragraph(esc(v), estilos["cover_meta_v"])])
    if filas:
        t = Table(filas, colWidths=[5.5 * cm, ancho_util - 5.5 * cm - 1 * cm])
        t.setStyle(TableStyle([
            ("LINEBELOW", (0, 0), (-1, -1), 0.4, GRID),
            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
            ("TOPPADDING", (0, 0), (-1, -1), 6),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
        ]))
        story.append(t)
    story.append(NextPageTemplate("normal"))
    story.append(PageBreak())

    # tabla de contenidos
    if not args.sin_toc:
        toc = TableOfContents()
        toc.levelStyles = [
            ParagraphStyle("t0", fontName=F_BOLD, fontSize=10.5, leading=16, leftIndent=0, spaceBefore=4),
            ParagraphStyle("t1", fontName=F_NORMAL, fontSize=9.5, leading=14, leftIndent=14),
            ParagraphStyle("t2", fontName=F_NORMAL, fontSize=8.8, leading=13, leftIndent=28, textColor=colors.HexColor("#444444")),
        ]
        story.append(Paragraph("Tabla de contenidos", estilos["toc_title"]))
        story.append(toc)
        story.append(PageBreak())

    conv = Conversor(os.path.dirname(os.path.abspath(args.entrada)), estilos, ancho_util)
    story.extend(conv.convertir(texto))

    doc.multiBuild(story)
    return salida


def main():
    ap = argparse.ArgumentParser(description="Convierte Markdown a PDF academico (ReportLab).")
    ap.add_argument("entrada", help="Archivo .md de entrada")
    ap.add_argument("-o", "--salida", help="PDF de salida (por defecto, mismo nombre que la entrada)")
    ap.add_argument("--titulo", help="Titulo (por defecto, el primer # del archivo)")
    ap.add_argument("--subtitulo", help="Subtitulo de la portada")
    ap.add_argument("--version-doc", help="Version del documento, p. ej. 1.0")
    ap.add_argument("--version-sw", help="Version del software, p. ej. 1.0.0")
    ap.add_argument("--fecha", help="Fecha (por defecto, hoy)")
    ap.add_argument("--autor", help="Autor o autores")
    ap.add_argument("--organizacion", help="Organizacion o institucion")
    ap.add_argument("--papel", choices=["a4", "letter"], default="letter", help="Tamano de papel")
    ap.add_argument("--sin-toc", action="store_true", help="Omitir tabla de contenidos")
    args = ap.parse_args()

    if not os.path.exists(args.entrada):
        sys.exit(f"No existe el archivo: {args.entrada}")
    salida = construir(args)
    print(f"PDF generado: {salida}")


if __name__ == "__main__":
    main()
