#!/usr/bin/env python3
"""
Markdown → Word (.docx) converter for the Japanese requirements documents.

Written rather than reached for off the shelf because Japanese .docx has one
trap that generic converters get wrong: Word tracks a SEPARATE font for East
Asian text (`w:eastAsia`) from the Latin one (`w:ascii`). Set only the Latin
font and Word silently falls back to a default gothic for every kana and kanji,
so the document renders in two mismatched typefaces — obvious to a Japanese
reader, invisible to a non-Japanese author. Every run here sets both.

Handles the subset of Markdown these documents actually use:
  headings, tables, fenced code, blockquotes, bullet/numbered lists,
  bold, inline code, links, horizontal rules, and the small amount of
  raw HTML in the footer blocks.

    python3 scripts/md2docx.py <input.md> [<input2.md> ...]
"""

import re
import sys
from pathlib import Path

from docx import Document
from docx.enum.section import WD_SECTION
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Pt, RGBColor, Cm

# Body text and headings. Yu Gothic is present on essentially every Japanese
# Windows and macOS install; Noto is the Linux fallback used when rendering here.
JP_FONT = "Yu Gothic"
JP_FONT_FALLBACK = "Noto Sans CJK JP"
# ASCII-art diagrams only line up if ONE font draws both the box-drawing
# characters and the Japanese labels inside the boxes, with CJK glyphs exactly
# twice the width of Latin ones. Mixing a Latin mono (Consolas) with a CJK mono
# breaks that ratio and the boxes come apart. MS Gothic is present on every
# Japanese Windows and holds a strict 2:1 ratio, so it is used for both roles.
MONO_FONT = "MS Gothic"
MONO_JP = "MS Gothic"

BRAND = RGBColor(0x15, 0x80, 0x3D)   # brand-700
INK = RGBColor(0x14, 0x21, 0x1A)
MUTED = RGBColor(0x5B, 0x6B, 0x62)
RULE = RGBColor(0xD8, 0xD2, 0xC6)


def set_run_font(run, *, latin=JP_FONT, east=JP_FONT, size=None, bold=None,
                 color=None, mono=False):
    """Apply a font to a run, setting the East Asian face explicitly."""
    if mono:
        latin, east = MONO_FONT, MONO_JP
    run.font.name = latin
    if size is not None:
        run.font.size = Pt(size)
    if bold is not None:
        run.font.bold = bold
    if color is not None:
        run.font.color.rgb = color
    rPr = run._element.get_or_add_rPr()
    rFonts = rPr.find(qn("w:rFonts"))
    if rFonts is None:
        rFonts = OxmlElement("w:rFonts")
        rPr.append(rFonts)
    rFonts.set(qn("w:ascii"), latin)
    rFonts.set(qn("w:hAnsi"), latin)
    # The attribute that generic converters omit.
    rFonts.set(qn("w:eastAsia"), east)


def shade(cell_or_par, hex_color):
    el = cell_or_par._tc if hasattr(cell_or_par, "_tc") else cell_or_par._p
    pr = el.get_or_add_tcPr() if hasattr(el, "get_or_add_tcPr") else el.get_or_add_pPr()
    sh = OxmlElement("w:shd")
    sh.set(qn("w:val"), "clear")
    sh.set(qn("w:fill"), hex_color)
    pr.append(sh)


def add_page_numbers(section):
    """Footer of the form '— 3 —' using a Word PAGE field."""
    p = section.footer.paragraphs[0]
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = p.add_run("— ")
    set_run_font(r, size=9, color=MUTED)

    run = p.add_run()
    set_run_font(run, size=9, color=MUTED)
    for el, attr in (("w:fldChar", ("w:fldCharType", "begin")),
                     ("w:instrText", None),
                     ("w:fldChar", ("w:fldCharType", "end"))):
        e = OxmlElement(el)
        if el == "w:instrText":
            e.set(qn("xml:space"), "preserve")
            e.text = "PAGE"
        elif attr:
            e.set(qn(attr[0]), attr[1])
        run._element.append(e)

    r2 = p.add_run(" —")
    set_run_font(r2, size=9, color=MUTED)


# Monospace CJK face used to rasterise diagrams. Both are checked so the script
# works on a bare container as well as a desktop.
MONO_TTF_CANDIDATES = [
    "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
    "/usr/share/fonts/truetype/fonts-japanese-gothic.ttf",
]

_diagram_seq = [0]


def render_diagram(lines_, outdir):
    """Rasterise an ASCII-art block to a PNG. Returns the path, or None."""
    try:
        from PIL import Image, ImageDraw, ImageFont
    except ImportError:
        return None

    body = [l.rstrip() for l in lines_]
    while body and not body[0].strip():
        body.pop(0)
    while body and not body[-1].strip():
        body.pop()
    if not body:
        return None

    path = next((p for p in MONO_TTF_CANDIDATES if Path(p).exists()), None)
    if not path:
        return None

    SCALE = 3               # render large, downscale for a crisp print result
    SIZE = 15 * SCALE
    PAD = 12 * SCALE
    try:
        font = ImageFont.truetype(path, SIZE)
    except Exception:
        return None

    # Glyphs are placed on an explicit character grid rather than by letting the
    # font advance them. No installed CJK font gives the metrics this art needs:
    # in IPAGothic the box-drawing glyphs are FULL width (same as kana) while
    # ASCII is half width, so drawing a line as one string pulls every border
    # out of alignment. Positioning each character at column * cell fixes the
    # geometry regardless of what the font thinks each glyph is worth.
    import unicodedata

    cell = SIZE / 2
    line_h = int(SIZE * 1.5)

    def cols(s):
        return sum(2 if unicodedata.east_asian_width(c) in ("W", "F") else 1 for c in s)

    w = int(max(cols(l) for l in body) * cell) + PAD * 2
    h = line_h * len(body) + PAD * 2

    img = Image.new("RGB", (w, h), (244, 246, 242))
    dr = ImageDraw.Draw(img)
    for n, l in enumerate(body):
        col = 0
        y = PAD + n * line_h
        for ch in l:
            if ch != " ":
                dr.text((PAD + col * cell, y), ch, font=font, fill=(20, 33, 26))
            col += 2 if unicodedata.east_asian_width(ch) in ("W", "F") else 1

    img = img.resize((w // SCALE, h // SCALE), Image.LANCZOS)
    _diagram_seq[0] += 1
    out = Path(outdir) / f".diagram-{_diagram_seq[0]}.png"
    img.save(out, "PNG", optimize=True)
    return out


INLINE = re.compile(r"(\*\*.+?\*\*|`[^`]+?`|\[[^\]]+?\]\([^)]+?\))")


def add_inline(par, text, *, size=10.5, base_bold=False, color=INK):
    """Render bold / inline-code / links inside a paragraph."""
    text = re.sub(r"<br\s*/?>", " ", text)
    for part in INLINE.split(text):
        if not part:
            continue
        if part.startswith("**") and part.endswith("**"):
            r = par.add_run(part[2:-2])
            set_run_font(r, size=size, bold=True, color=color)
        elif part.startswith("`") and part.endswith("`"):
            r = par.add_run(part[1:-1])
            set_run_font(r, size=size - 0.5, mono=True, color=RGBColor(0x9F, 0x12, 0x39))
        elif part.startswith("["):
            m = re.match(r"\[([^\]]+)\]\(([^)]+)\)", part)
            label = m.group(1) if m else part
            r = par.add_run(label)
            set_run_font(r, size=size, color=BRAND, bold=base_bold)
            r.font.underline = True
        else:
            r = par.add_run(part)
            set_run_font(r, size=size, bold=base_bold, color=color)


def strip_html(line):
    return re.sub(r"<[^>]+>", "", line).strip()


def convert(md_path: Path, out_path: Path):
    lines = md_path.read_text(encoding="utf-8").split("\n")
    doc = Document()

    sec = doc.sections[0]
    sec.page_width, sec.page_height = Cm(21.0), Cm(29.7)      # A4
    for m in ("top_margin", "bottom_margin"):
        setattr(sec, m, Cm(2.2))
    for m in ("left_margin", "right_margin"):
        setattr(sec, m, Cm(2.0))
    add_page_numbers(sec)

    # Normal style carries the Japanese font so stray runs inherit it too.
    normal = doc.styles["Normal"]
    normal.font.name = JP_FONT
    normal.font.size = Pt(10.5)
    normal.element.rPr.rFonts.set(qn("w:eastAsia"), JP_FONT)

    i = 0
    while i < len(lines):
        raw = lines[i]
        line = raw.rstrip()

        # ---- fenced code -------------------------------------------------
        if line.startswith("```"):
            i += 1
            buf = []
            while i < len(lines) and not lines[i].startswith("```"):
                buf.append(lines[i])
                i += 1
            i += 1

            # Every fenced block in these documents is an ASCII-art diagram
            # whose box borders only close if the reader happens to have a
            # monospace CJK font with an exact 2:1 width ratio installed.
            # That is not something to gamble on in a client deliverable, so
            # diagrams are rasterised here with a known font and embedded as
            # pictures — they then look identical on every machine.
            img = render_diagram(buf, out_path.parent)
            if img:
                p = doc.add_paragraph()
                p.alignment = WD_ALIGN_PARAGRAPH.CENTER
                p.paragraph_format.space_before = Pt(6)
                p.paragraph_format.space_after = Pt(10)
                p.add_run().add_picture(str(img), width=Cm(16.4))
            else:
                p = doc.add_paragraph()
                p.paragraph_format.left_indent = Cm(0.4)
                shade(p, "F4F6F2")
                for n, code in enumerate(buf):
                    r = p.add_run(code)
                    set_run_font(r, size=8.5, mono=True, color=INK)
                    if n < len(buf) - 1:
                        r.add_break()
            continue

        # ---- tables ------------------------------------------------------
        if line.startswith("|") and i + 1 < len(lines) and re.match(r"^\|[\s:|-]+\|$", lines[i + 1].strip()):
            header = [c.strip() for c in line.strip().strip("|").split("|")]
            i += 2
            rows = []
            while i < len(lines) and lines[i].strip().startswith("|"):
                rows.append([c.strip() for c in lines[i].strip().strip("|").split("|")])
                i += 1
            cols = len(header)
            t = doc.add_table(rows=1, cols=cols)
            t.style = "Table Grid"
            t.alignment = WD_TABLE_ALIGNMENT.CENTER
            for c, txt in enumerate(header):
                cell = t.rows[0].cells[c]
                cell.text = ""
                shade(cell, "E8F2EA")
                add_inline(cell.paragraphs[0], txt, size=9.5, base_bold=True)
            for row in rows:
                cells = t.add_row().cells
                for c in range(cols):
                    cells[c].text = ""
                    add_inline(cells[c].paragraphs[0], row[c] if c < len(row) else "", size=9.5)
            doc.add_paragraph().paragraph_format.space_after = Pt(4)
            continue

        # ---- headings ----------------------------------------------------
        m = re.match(r"^(#{1,4})\s+(.*)$", line)
        if m:
            level, text = len(m.group(1)), strip_html(m.group(2))
            text = re.sub(r"\*\*(.+?)\*\*", r"\1", text)
            p = doc.add_paragraph()
            sizes = {1: 20, 2: 15, 3: 12.5, 4: 11}
            p.paragraph_format.space_before = Pt({1: 0, 2: 16, 3: 12, 4: 10}[level])
            p.paragraph_format.space_after = Pt(6)
            r = p.add_run(text)
            set_run_font(r, size=sizes[level], bold=True,
                         color=BRAND if level <= 2 else INK)
            if level == 1:
                p.alignment = WD_ALIGN_PARAGRAPH.CENTER
            if level == 2:
                pPr = p._p.get_or_add_pPr()
                bdr = OxmlElement("w:pBdr")
                bottom = OxmlElement("w:bottom")
                bottom.set(qn("w:val"), "single")
                bottom.set(qn("w:sz"), "6")
                bottom.set(qn("w:color"), "15803D")
                bdr.append(bottom)
                pPr.append(bdr)
            i += 1
            continue

        # ---- horizontal rule --------------------------------------------
        if re.match(r"^-{3,}$", line):
            p = doc.add_paragraph()
            pPr = p._p.get_or_add_pPr()
            bdr = OxmlElement("w:pBdr")
            bottom = OxmlElement("w:bottom")
            bottom.set(qn("w:val"), "single")
            bottom.set(qn("w:sz"), "4")
            bottom.set(qn("w:color"), "D8D2C6")
            bdr.append(bottom)
            pPr.append(bdr)
            i += 1
            continue

        # ---- blockquote --------------------------------------------------
        if line.startswith(">"):
            buf = []
            while i < len(lines) and lines[i].startswith(">"):
                buf.append(lines[i].lstrip(">").strip())
                i += 1
            p = doc.add_paragraph()
            p.paragraph_format.left_indent = Cm(0.6)
            p.paragraph_format.space_before = Pt(6)
            p.paragraph_format.space_after = Pt(8)
            shade(p, "FBF8F0")
            pPr = p._p.get_or_add_pPr()
            bdr = OxmlElement("w:pBdr")
            left = OxmlElement("w:left")
            left.set(qn("w:val"), "single")
            left.set(qn("w:sz"), "18")
            left.set(qn("w:color"), "CA8A04")
            bdr.append(left)
            pPr.append(bdr)
            add_inline(p, " ".join(x for x in buf if x), size=10)
            continue

        # ---- lists -------------------------------------------------------
        m = re.match(r"^(\s*)[-*]\s+(.*)$", line)
        if m:
            depth = len(m.group(1)) // 2
            p = doc.add_paragraph(style="List Bullet")
            p.paragraph_format.left_indent = Cm(0.6 + depth * 0.5)
            p.paragraph_format.space_after = Pt(2)
            add_inline(p, m.group(2))
            i += 1
            continue

        m = re.match(r"^(\s*)\d+\.\s+(.*)$", line)
        if m:
            p = doc.add_paragraph(style="List Number")
            p.paragraph_format.left_indent = Cm(0.6)
            p.paragraph_format.space_after = Pt(2)
            add_inline(p, m.group(2))
            i += 1
            continue

        # ---- blank / html-only ------------------------------------------
        if not line.strip():
            i += 1
            continue
        if re.match(r"^\s*</?(div|p|sub|sup|br|img|table|tr|td)", line.strip()):
            txt = strip_html(line)
            if txt:
                p = doc.add_paragraph()
                p.alignment = WD_ALIGN_PARAGRAPH.CENTER
                add_inline(p, txt, size=9, color=MUTED)
            i += 1
            continue

        # ---- body paragraph ---------------------------------------------
        p = doc.add_paragraph()
        p.paragraph_format.space_after = Pt(4)
        p.paragraph_format.line_spacing = 1.4
        add_inline(p, strip_html(line) if "<" in line else line)
        i += 1

    doc.save(str(out_path))

    # The rasterised diagrams are copied into the .docx package on save, so the
    # loose PNGs beside it are build residue rather than deliverables.
    for tmp in Path(out_path).parent.glob(".diagram-*.png"):
        tmp.unlink(missing_ok=True)

    return out_path


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print(__doc__)
        sys.exit(1)
    for arg in sys.argv[1:]:
        src = Path(arg)
        dst = src.with_suffix(".docx")
        convert(src, dst)
        print(f"  {dst}  ({dst.stat().st_size:,} bytes)")
