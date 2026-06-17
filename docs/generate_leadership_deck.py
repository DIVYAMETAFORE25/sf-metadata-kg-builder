"""
Generates a polished, leadership-ready PowerPoint deck describing the Metafore
Salesforce Metadata -> Knowledge Graph project for the CEO and senior leadership.

Run:    python docs/generate_leadership_deck.py
Output: docs/Metafore_Leadership_Overview.pptx
"""

from __future__ import annotations

import os

from pptx import Presentation
from pptx.util import Inches, Pt, Emu
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.enum.shapes import MSO_SHAPE
from pptx.oxml.ns import qn

# ---------------------------------------------------------------------------
# Brand palette (Metafore teal)
# ---------------------------------------------------------------------------
BRAND = RGBColor(0x1A, 0x64, 0x65)        # teal 600
BRAND_DARK = RGBColor(0x10, 0x3F, 0x40)   # deep teal
ACCENT = RGBColor(0x0E, 0x93, 0x84)       # teal accent
ACCENT_LIGHT = RGBColor(0x5E, 0xC5, 0xB8)  # soft teal
INK = RGBColor(0x1F, 0x2A, 0x2B)          # near-black text
MUTED = RGBColor(0x5B, 0x6B, 0x6C)        # muted grey
LIGHT = RGBColor(0xFF, 0xFF, 0xFF)
PANEL = RGBColor(0xEE, 0xF4, 0xF4)        # light teal panel
PANEL_2 = RGBColor(0xE2, 0xEE, 0xED)      # slightly deeper panel
GOLD = RGBColor(0xE0, 0x9F, 0x3E)         # accent gold for highlights

FONT = "Calibri"
FONT_LIGHT = "Calibri Light"

# Widescreen 16:9
SLIDE_W = Inches(13.333)
SLIDE_H = Inches(7.5)


# ---------------------------------------------------------------------------
# Low-level helpers
# ---------------------------------------------------------------------------
def _set_fill(shape, color: RGBColor):
    shape.fill.solid()
    shape.fill.fore_color.rgb = color
    shape.line.fill.background()


def _no_fill(shape):
    shape.fill.background()
    shape.line.fill.background()


def add_rect(slide, x, y, w, h, color, line_color=None, line_w=None):
    shp = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, x, y, w, h)
    shp.shadow.inherit = False
    if color is None:
        shp.fill.background()
    else:
        shp.fill.solid()
        shp.fill.fore_color.rgb = color
    if line_color is None:
        shp.line.fill.background()
    else:
        shp.line.color.rgb = line_color
        shp.line.width = line_w or Pt(1)
    return shp


def add_round_rect(slide, x, y, w, h, color, line_color=None, line_w=None, radius=0.08):
    shp = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, x, y, w, h)
    shp.shadow.inherit = False
    try:
        shp.adjustments[0] = radius
    except Exception:
        pass
    if color is None:
        shp.fill.background()
    else:
        shp.fill.solid()
        shp.fill.fore_color.rgb = color
    if line_color is None:
        shp.line.fill.background()
    else:
        shp.line.color.rgb = line_color
        shp.line.width = line_w or Pt(1)
    return shp


def add_text(
    slide,
    x,
    y,
    w,
    h,
    runs,
    align=PP_ALIGN.LEFT,
    anchor=MSO_ANCHOR.TOP,
    space_after=4,
    line_spacing=1.05,
    wrap=True,
):
    """runs: list of paragraphs; each paragraph is a list of (text, size, color, bold, italic, font)."""
    tb = slide.shapes.add_textbox(x, y, w, h)
    tf = tb.text_frame
    tf.word_wrap = wrap
    tf.vertical_anchor = anchor
    tf.margin_left = 0
    tf.margin_right = 0
    tf.margin_top = 0
    tf.margin_bottom = 0
    for i, para in enumerate(runs):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.alignment = align
        p.space_after = Pt(space_after)
        p.space_before = Pt(0)
        p.line_spacing = line_spacing
        for (text, size, color, bold, italic, font) in para:
            r = p.add_run()
            r.text = text
            r.font.size = Pt(size)
            r.font.color.rgb = color
            r.font.bold = bold
            r.font.italic = italic
            r.font.name = font or FONT
    return tb


def R(text, size=14, color=INK, bold=False, italic=False, font=FONT):
    return (text, size, color, bold, italic, font)


def add_bullets(slide, x, y, w, h, items, size=14, color=INK, gap=6, lead_color=ACCENT,
                line_spacing=1.05):
    """items: list of (lead, body) or plain str."""
    tb = slide.shapes.add_textbox(x, y, w, h)
    tf = tb.text_frame
    tf.word_wrap = True
    tf.margin_left = 0
    tf.margin_right = 0
    tf.margin_top = 0
    tf.margin_bottom = 0
    for i, item in enumerate(items):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.space_after = Pt(gap)
        p.space_before = Pt(0)
        p.line_spacing = line_spacing
        # bullet dot
        dot = p.add_run()
        dot.text = "\u25AA  "
        dot.font.size = Pt(size)
        dot.font.color.rgb = lead_color
        dot.font.bold = True
        dot.font.name = FONT
        if isinstance(item, tuple):
            lead, body = item
            r1 = p.add_run()
            r1.text = lead
            r1.font.size = Pt(size)
            r1.font.bold = True
            r1.font.color.rgb = color
            r1.font.name = FONT
            r2 = p.add_run()
            r2.text = body
            r2.font.size = Pt(size)
            r2.font.color.rgb = color
            r2.font.name = FONT
        else:
            r = p.add_run()
            r.text = item
            r.font.size = Pt(size)
            r.font.color.rgb = color
            r.font.name = FONT
    return tb


def add_chevron(slide, x, y, w, h, color, text, text_color=LIGHT, size=11):
    shp = slide.shapes.add_shape(MSO_SHAPE.CHEVRON, x, y, w, h)
    shp.shadow.inherit = False
    _set_fill(shp, color)
    tf = shp.text_frame
    tf.word_wrap = True
    tf.margin_left = Inches(0.05)
    tf.margin_right = Inches(0.12)
    tf.margin_top = Inches(0.02)
    tf.margin_bottom = Inches(0.02)
    p = tf.paragraphs[0]
    p.alignment = PP_ALIGN.CENTER
    r = p.add_run()
    r.text = text
    r.font.size = Pt(size)
    r.font.bold = True
    r.font.color.rgb = text_color
    r.font.name = FONT
    return shp


def section_header(slide, number, title, subtitle=None):
    """Standard top band for content slides."""
    add_rect(slide, 0, 0, SLIDE_W, Inches(1.15), BRAND)
    add_rect(slide, 0, Inches(1.15), SLIDE_W, Inches(0.06), ACCENT)
    # number chip
    chip = add_round_rect(slide, Inches(0.5), Inches(0.28), Inches(0.62), Inches(0.62),
                          ACCENT, radius=0.25)
    tf = chip.text_frame
    tf.vertical_anchor = MSO_ANCHOR.MIDDLE
    p = tf.paragraphs[0]
    p.alignment = PP_ALIGN.CENTER
    r = p.add_run()
    r.text = str(number)
    r.font.size = Pt(24)
    r.font.bold = True
    r.font.color.rgb = LIGHT
    r.font.name = FONT
    # title
    runs = [[R(title, 26, LIGHT, True)]]
    if subtitle:
        runs.append([R(subtitle, 13, ACCENT_LIGHT, False, True)])
    add_text(slide, Inches(1.35), Inches(0.22), Inches(11.4), Inches(0.85), runs,
             anchor=MSO_ANCHOR.MIDDLE, space_after=2)


def footer(slide, idx):
    add_text(slide, Inches(0.5), Inches(7.12), Inches(8), Inches(0.3),
             [[R("Metafore  \u2022  Salesforce Metadata \u2192 Knowledge Graph",
                 9, MUTED)]])
    add_text(slide, Inches(11.3), Inches(7.12), Inches(1.6), Inches(0.3),
             [[R(f"{idx}", 9, MUTED, True)]], align=PP_ALIGN.RIGHT)


def blank_slide(prs):
    return prs.slides.add_slide(prs.slide_layouts[6])


# ---------------------------------------------------------------------------
# Slide 0 — Title
# ---------------------------------------------------------------------------
def slide_title(prs):
    s = blank_slide(prs)
    add_rect(s, 0, 0, SLIDE_W, SLIDE_H, BRAND_DARK)
    # decorative panels
    add_rect(s, 0, 0, Inches(0.35), SLIDE_H, ACCENT)
    add_rect(s, Inches(8.4), 0, Inches(4.93), SLIDE_H, BRAND)
    # faux graph dots on right
    import random
    random.seed(7)
    nodes = [(random.uniform(8.8, 12.9), random.uniform(0.7, 6.8)) for _ in range(11)]
    for i in range(len(nodes)):
        for j in range(i + 1, len(nodes)):
            if random.random() < 0.22:
                x1, y1 = nodes[i]
                x2, y2 = nodes[j]
                ln = s.shapes.add_connector(2, Inches(x1), Inches(y1), Inches(x2), Inches(y2))
                ln.line.color.rgb = ACCENT
                ln.line.width = Pt(0.75)
                ln.shadow.inherit = False
    for (nx, ny) in nodes:
        d = random.choice([0.18, 0.24, 0.3])
        dot = s.shapes.add_shape(MSO_SHAPE.OVAL, Inches(nx), Inches(ny), Inches(d), Inches(d))
        dot.shadow.inherit = False
        _set_fill(dot, ACCENT_LIGHT)

    add_text(s, Inches(0.8), Inches(1.5), Inches(7.3), Inches(0.5),
             [[R("INTERNAL  \u2022  SENIOR LEADERSHIP BRIEFING", 13, ACCENT_LIGHT, True)]])
    add_text(s, Inches(0.8), Inches(2.1), Inches(7.4), Inches(2.2),
             [[R("Metafore", 58, LIGHT, True, font=FONT_LIGHT)],
              [R("Turning Salesforce metadata into a", 22, ACCENT_LIGHT)],
              [R("queryable Knowledge Graph", 22, LIGHT, True)]],
             space_after=4, line_spacing=1.0)
    add_text(s, Inches(0.8), Inches(5.4), Inches(7.2), Inches(1.2),
             [[R("From hundreds of XML files and Apex classes to a navigable map of the",
                 14, ACCENT_LIGHT)],
              [R("business in minutes \u2014 not weeks of manual documentation.",
                 14, ACCENT_LIGHT)]], line_spacing=1.15)
    add_text(s, Inches(0.8), Inches(6.7), Inches(7), Inches(0.4),
             [[R("Product & Engineering  |  June 2026", 12, MUTED)]])
    return s


# ---------------------------------------------------------------------------
# Slide 1 — Introduction
# ---------------------------------------------------------------------------
def slide_intro(prs):
    s = blank_slide(prs)
    section_header(s, 1, "Introduction",
                   "What Metafore is and why it matters")

    add_text(s, Inches(0.5), Inches(1.45), Inches(12.3), Inches(0.9),
             [[R("Every Salesforce org already encodes a complete picture of how the "
                 "business runs \u2014 ", 15, INK),
               R("but it is hidden inside files, naming conventions and implicit "
                 "relationships.", 15, INK, True)],
              [R("Metafore surfaces that picture automatically as a knowledge graph.",
                 15, BRAND, True)]],
             line_spacing=1.1, space_after=3)

    # The problem / The solution two-panel
    py = Inches(2.65)
    ph = Inches(2.35)
    pw = Inches(6.0)
    add_round_rect(s, Inches(0.5), py, pw, ph, PANEL, radius=0.05)
    add_text(s, Inches(0.8), Inches(2.85), Inches(5.4), Inches(0.4),
             [[R("THE PROBLEM TODAY", 13, BRAND_DARK, True)]])
    add_bullets(s, Inches(0.8), Inches(3.35), Inches(5.45), Inches(1.6),
                ["Metadata is spread across hundreds of XML & Apex files",
                 "Key relationships are implicit, not declared",
                 "Manual audits take weeks and go stale immediately",
                 "Output is not reusable or machine-readable"],
                size=12.5, gap=5, lead_color=MUTED)

    add_round_rect(s, Inches(6.83), py, pw, ph, BRAND, radius=0.05)
    add_text(s, Inches(7.13), Inches(2.85), Inches(5.4), Inches(0.4),
             [[R("THE METAFORE WAY", 13, ACCENT_LIGHT, True)]])
    add_bullets(s, Inches(7.13), Inches(3.35), Inches(5.45), Inches(1.6),
                ["Ingest a metadata ZIP or connect a live org",
                 "Parse every artifact into structured JSON",
                 "Build a typed, provenance-tracked knowledge graph",
                 "Explore it visually \u2014 rules + AI working together"],
                size=12.5, gap=5, color=LIGHT, lead_color=ACCENT_LIGHT)

    # Value metrics strip
    metrics = [("Weeks \u2192 Minutes", "Time to document an org"),
               ("100%", "Local-first parsing, data stays private"),
               ("Rules + AI", "Hybrid graph with confidence scores")]
    mx = Inches(0.5)
    mw = Inches(4.06)
    for (big, small) in metrics:
        add_round_rect(s, mx, Inches(5.3), mw, Inches(1.35), PANEL_2, radius=0.06)
        add_text(s, mx, Inches(5.5), mw, Inches(0.6),
                 [[R(big, 22, BRAND, True)]], align=PP_ALIGN.CENTER)
        add_text(s, mx, Inches(6.12), mw, Inches(0.5),
                 [[R(small, 12, MUTED)]], align=PP_ALIGN.CENTER)
        mx = Emu(int(mx) + int(mw) + int(Inches(0.07)))
    footer(s, 2)
    return s


# ---------------------------------------------------------------------------
# Slide 2 — Structure of the Metadata ZIP
# ---------------------------------------------------------------------------
def slide_zip(prs):
    s = blank_slide(prs)
    section_header(s, 2, "Input \u2014 The Metadata ZIP",
                   "What we ingest and how it is organised")

    add_text(s, Inches(0.5), Inches(1.4), Inches(12.3), Inches(0.7),
             [[R("Metafore accepts a Salesforce source-format bundle ", 14, INK),
               R("(force-app.zip)", 14, BRAND, True, font="Consolas"),
               R(" or a folder of metadata files. Each file type is "
                 "recognised by its path and extension.", 14, INK)]],
             line_spacing=1.1)

    # Folder tree panel (left)
    add_round_rect(s, Inches(0.5), Inches(2.25), Inches(5.55), Inches(4.4),
                   RGBColor(0x10, 0x2B, 0x2C), radius=0.04)
    add_text(s, Inches(0.75), Inches(2.42), Inches(5), Inches(0.4),
             [[R("force-app/  (source bundle)", 12, ACCENT_LIGHT, True, font="Consolas")]])
    tree = [
        ("force-app/main/default/", ACCENT_LIGHT, 0),
        ("objects/", LIGHT, 1),
        ("Account/Account.object-meta.xml", MUTED, 2),
        ("fields/Industry__c.field-meta.xml", MUTED, 2),
        ("recordTypes/Business.recordType...", MUTED, 2),
        ("flows/", LIGHT, 1),
        ("Lead_Scoring.flow-meta.xml", MUTED, 2),
        ("classes/", LIGHT, 1),
        ("CaseRouter.cls", MUTED, 2),
        ("permissionsets/", LIGHT, 1),
        ("Agent_Access.permissionset...", MUTED, 2),
        ("profiles/", LIGHT, 1),
        ("Admin.profile-meta.xml", MUTED, 2),
    ]
    tb = s.shapes.add_textbox(Inches(0.75), Inches(2.85), Inches(5.2), Inches(3.7))
    tf = tb.text_frame
    tf.word_wrap = True
    for i, (txt, col, depth) in enumerate(tree):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.space_after = Pt(4)
        p.line_spacing = 1.0
        r = p.add_run()
        prefix = "    " * depth + ("\u2514\u2500 " if depth > 0 else "")
        r.text = prefix + txt
        r.font.size = Pt(11.5)
        r.font.name = "Consolas"
        r.font.color.rgb = col
        r.font.bold = depth <= 1

    # Artifact types (right)
    add_text(s, Inches(6.4), Inches(2.2), Inches(6.4), Inches(0.4),
             [[R("WHAT EACH FILE BECOMES", 13, BRAND_DARK, True)]])
    cards = [
        ("Objects", "API name, label, sharing model, deploy status"),
        ("Fields", "Type, required, picklist, formula, reference target"),
        ("Record Types", "Label, active flag, owning object"),
        ("Flows", "Status, process type, trigger object, decisions"),
        ("Apex Classes", "Referenced objects, keywords, logic category"),
        ("Permission Sets / Profiles", "Object, field & user permissions"),
    ]
    cy = 2.7
    for (name, desc) in cards:
        add_round_rect(s, Inches(6.4), Inches(cy), Inches(6.43), Inches(0.6), PANEL, radius=0.12)
        add_rect(s, Inches(6.4), Inches(cy), Inches(0.1), Inches(0.6), ACCENT)
        add_text(s, Inches(6.62), Inches(cy + 0.04), Inches(6.1), Inches(0.55),
                 [[R(name + "   ", 12.5, BRAND_DARK, True), R(desc, 11, MUTED)]],
                 anchor=MSO_ANCHOR.MIDDLE)
        cy += 0.66
    footer(s, 3)
    return s


# ---------------------------------------------------------------------------
# Slide 3 — Live Salesforce connection
# ---------------------------------------------------------------------------
def slide_live(prs):
    s = blank_slide(prs)
    section_header(s, 3, "Connecting to a Live Salesforce Org",
                   "Same pipeline, real-time metadata \u2014 no manual export")

    add_text(s, Inches(0.5), Inches(1.4), Inches(12.3), Inches(0.7),
             [[R("Beyond uploading a ZIP, Metafore can pull metadata ", 14, INK),
               R("directly from a connected org", 14, BRAND, True),
               R(" using the Salesforce CLI \u2014 the retrieved files feed the "
                 "exact same parser.", 14, INK)]], line_spacing=1.1)

    # Flow of 4 steps
    steps = [
        ("Authenticate", "Secure web login\n(sf org login web)"),
        ("List Orgs", "Pick the target\nconnected org"),
        ("Retrieve", "Pull live metadata\nvia Salesforce CLI"),
        ("Parse", "Same Stage-1 parser\nas a ZIP upload"),
    ]
    sx = 0.5
    sw = 2.95
    for i, (t, d) in enumerate(steps):
        card = add_round_rect(s, Inches(sx), Inches(2.4), Inches(sw), Inches(1.7),
                              PANEL if i % 2 == 0 else PANEL_2, radius=0.06)
        add_text(s, Inches(sx), Inches(2.6), Inches(sw), Inches(0.5),
                 [[R(f"{i+1}", 22, ACCENT, True)]], align=PP_ALIGN.CENTER)
        add_text(s, Inches(sx), Inches(3.12), Inches(sw), Inches(0.4),
                 [[R(t, 15, BRAND_DARK, True)]], align=PP_ALIGN.CENTER)
        add_text(s, Inches(sx), Inches(3.5), Inches(sw), Inches(0.6),
                 [[R(line, 11, MUTED)] for line in d.split("\n")],
                 align=PP_ALIGN.CENTER, space_after=0, line_spacing=1.0)
        if i < 3:
            ar = s.shapes.add_shape(MSO_SHAPE.RIGHT_ARROW, Inches(sx + sw - 0.02),
                                    Inches(3.05), Inches(0.32), Inches(0.35))
            ar.shadow.inherit = False
            _set_fill(ar, ACCENT)
        sx += sw + 0.18

    # Key points panel
    add_round_rect(s, Inches(0.5), Inches(4.5), Inches(7.7), Inches(2.15), PANEL, radius=0.05)
    add_text(s, Inches(0.8), Inches(4.65), Inches(7), Inches(0.4),
             [[R("WHY THIS MATTERS", 13, BRAND_DARK, True)]])
    add_bullets(s, Inches(0.8), Inches(5.12), Inches(7.2), Inches(1.5),
                [("No manual export. ", "Always reflects the current state of the org."),
                 ("One pipeline. ", "Live retrieval and ZIP upload share the same parser."),
                 ("Multi-org ready. ", "Switch between any authenticated org on demand.")],
                size=12.5, gap=6)

    # Security callout
    add_round_rect(s, Inches(8.4), Inches(4.5), Inches(4.43), Inches(2.15), BRAND, radius=0.05)
    add_text(s, Inches(8.7), Inches(4.7), Inches(3.9), Inches(1.9),
             [[R("\U0001F512  Security by design", 14, LIGHT, True)],
              [R("Credentials are handled by the Salesforce CLI; secrets and API "
                 "keys stay server-side and never reach the browser.", 12.5,
                 ACCENT_LIGHT)]], line_spacing=1.15, space_after=8)
    footer(s, 4)
    return s


# ---------------------------------------------------------------------------
# Slide 4 — Technical architecture
# ---------------------------------------------------------------------------
def slide_arch(prs):
    s = blank_slide(prs)
    section_header(s, 4, "Overall Technical Architecture",
                   "A clean separation between browser, services and intelligence")

    # Three layered columns
    cols = [
        ("FRONTEND  (Browser)", BRAND, [
            ("React 18 + TypeScript + Vite 6", ""),
            ("Tailwind CSS v4 UI", ""),
            ("In-browser ZIP extract & XML parse", ""),
            ("Interactive graph viewer", ""),
            ("Local-first \u2014 data stays on machine", ""),
        ]),
        ("SERVICES  (Node API)", ACCENT, [
            ("Express proxy (port 8787)", ""),
            ("Live org retrieve via Salesforce CLI", ""),
            ("LLM enrichment proxy", ""),
            ("API keys held server-side only", ""),
            ("Health & config endpoints", ""),
        ]),
        ("INTELLIGENCE  (AI)", GOLD, [
            ("OpenAI GPT-4o (primary)", ""),
            ("Claude (automatic fallback)", ""),
            ("Scores & proposes business edges", ""),
            ("Merged via noisy-OR confidence", ""),
            ("Optional \u2014 rules work without it", ""),
        ]),
    ]
    cx = 0.5
    cw = 4.06
    for (title, color, items) in cols:
        add_round_rect(s, Inches(cx), Inches(1.45), Inches(cw), Inches(3.4), PANEL, radius=0.04)
        add_rect(s, Inches(cx), Inches(1.45), Inches(cw), Inches(0.55), color)
        add_text(s, Inches(cx), Inches(1.5), Inches(cw), Inches(0.45),
                 [[R(title, 13, LIGHT, True)]], align=PP_ALIGN.CENTER,
                 anchor=MSO_ANCHOR.MIDDLE)
        add_bullets(s, Inches(cx + 0.25), Inches(2.2), Inches(cw - 0.45), Inches(2.5),
                    [it[0] for it in items], size=12, gap=8, lead_color=color)
        cx += cw + 0.07

    # Deployment strip
    add_round_rect(s, Inches(0.5), Inches(5.05), Inches(12.33), Inches(1.5),
                   RGBColor(0x10, 0x2B, 0x2C), radius=0.05)
    add_text(s, Inches(0.8), Inches(5.18), Inches(6), Inches(0.4),
             [[R("DEPLOYMENT & DATA FLOW", 13, ACCENT_LIGHT, True)]])
    # chevrons
    chev = [
        ("Metadata ZIP / Live Org", BRAND),
        ("Parse \u2192 JSON", ACCENT),
        ("Build Knowledge Graph", ACCENT),
        ("AI Enrichment", GOLD),
        ("Graph Viewer", BRAND),
    ]
    chx = 0.8
    chw = 2.42
    for (txt, col) in chev:
        add_chevron(s, Inches(chx), Inches(5.65), Inches(chw), Inches(0.62), col, txt, size=10.5)
        chx += chw - 0.18
    add_text(s, Inches(0.8), Inches(6.32), Inches(11.8), Inches(0.3),
             [[R("Packaged with Docker Compose \u2014 nginx-served frontend + Node API, "
                 "one command to run.", 11, MUTED, italic=True)]])
    footer(s, 5)
    return s


# ---------------------------------------------------------------------------
# Slide 5 — Parsed JSON methodology
# ---------------------------------------------------------------------------
def slide_parsed(prs):
    s = blank_slide(prs)
    section_header(s, 5, "Parsed JSON Methodology",
                   "From raw files to a clean, typed contract")

    add_text(s, Inches(0.5), Inches(1.4), Inches(12.3), Inches(0.65),
             [[R("Each file is ", 14, INK),
               R("classified by type", 14, BRAND, True),
               R(", routed to a dedicated parser, and turned into structured "
                 "records \u2014 with warnings surfaced, never silently dropped.",
                 14, INK)]], line_spacing=1.1)

    # left: method steps
    add_text(s, Inches(0.5), Inches(2.15), Inches(6), Inches(0.4),
             [[R("HOW PARSING WORKS", 13, BRAND_DARK, True)]])
    add_bullets(s, Inches(0.5), Inches(2.62), Inches(6.1), Inches(4),
                [("Classify. ", "File kind detected from path/extension \u2014 not guesswork."),
                 ("Dispatch. ", "Each kind handled by a purpose-built parser."),
                 ("Extract. ", "XML via fast-xml-parser; Apex via targeted regex."),
                 ("Type. ", "Booleans & numbers typed; reference targets resolved."),
                 ("Warn. ", "Missing labels / unresolved refs flagged with severity."),
                 ("Export. ", "One parsed_metadata.json \u2014 the input to the graph.")],
                size=12.5, gap=9)

    # right: JSON sample
    add_round_rect(s, Inches(6.85), Inches(2.15), Inches(5.98), Inches(4.4),
                   RGBColor(0x10, 0x2B, 0x2C), radius=0.04)
    add_text(s, Inches(7.1), Inches(2.3), Inches(5), Inches(0.4),
             [[R("parsed_metadata.json", 12, ACCENT_LIGHT, True, font="Consolas")]])
    json_lines = [
        ('{', LIGHT),
        ('  "objects": [{', LIGHT),
        ('    "apiName": "Case",', ACCENT_LIGHT),
        ('    "label": "Case",', ACCENT_LIGHT),
        ('    "sharingModel": "Private",', ACCENT_LIGHT),
        ('    "fields": [{', LIGHT),
        ('      "apiName": "Priority__c",', ACCENT_LIGHT),
        ('      "type": "Picklist",', ACCENT_LIGHT),
        ('      "referenceTo": null }] }],', ACCENT_LIGHT),
        ('  "flows": [...], "apexClasses": [...],', LIGHT),
        ('  "stats": { "filesParsed": 142,', GOLD_HEX := RGBColor(0xE0, 0x9F, 0x3E)),
        ('             "filesSkipped": 3 },', GOLD_HEX),
        ('  "warnings": [{ "severity": "high" }]', RGBColor(0xF0, 0x9B, 0x9B)),
        ('}', LIGHT),
    ]
    tb = s.shapes.add_textbox(Inches(7.1), Inches(2.75), Inches(5.6), Inches(3.7))
    tf = tb.text_frame
    tf.word_wrap = True
    for i, (txt, col) in enumerate(json_lines):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.space_after = Pt(3)
        p.line_spacing = 1.0
        r = p.add_run()
        r.text = txt
        r.font.size = Pt(11.5)
        r.font.name = "Consolas"
        r.font.color.rgb = col
    footer(s, 6)
    return s


# ---------------------------------------------------------------------------
# Slide 6 — Conversion to KG (default + custom ontology) + viewer
# ---------------------------------------------------------------------------
def slide_kg(prs):
    s = blank_slide(prs)
    section_header(s, 6, "Building the Knowledge Graph",
                   "Default ontology, custom ontology, and the interactive viewer")

    add_text(s, Inches(0.5), Inches(1.35), Inches(12.3), Inches(0.6),
             [[R("The parsed JSON becomes a graph of ", 14, INK),
               R("typed nodes and edges", 14, BRAND, True),
               R(". Every edge carries a confidence score and a source \u2014 "
                 "fully traceable.", 14, INK)]], line_spacing=1.05)

    # Two ontology panels
    add_round_rect(s, Inches(0.5), Inches(2.05), Inches(6.0), Inches(2.55), PANEL, radius=0.05)
    add_text(s, Inches(0.78), Inches(2.18), Inches(5.5), Inches(0.4),
             [[R("DEFAULT ONTOLOGY", 13, BRAND_DARK, True),
               R("  (built-in)", 11, MUTED, italic=True)]])
    add_bullets(s, Inches(0.78), Inches(2.62), Inches(5.5), Inches(2),
                [("Salesforce-native schema. ", "Objects, Fields, Flows, Apex, Permissions."),
                 ("Deterministic edges. ", "HAS_FIELD, REFERENCES, RECORD_TYPE_OF at full confidence."),
                 ("Rule-inferred edges. ", "AUTOMATES, OPERATES_ON from names & triggers.")],
                size=12, gap=7)

    add_round_rect(s, Inches(6.83), Inches(2.05), Inches(6.0), Inches(2.55), PANEL_2, radius=0.05)
    add_text(s, Inches(7.11), Inches(2.18), Inches(5.5), Inches(0.4),
             [[R("CUSTOM ONTOLOGY", 13, BRAND_DARK, True),
               R("  (your business model)", 11, MUTED, italic=True)]])
    add_bullets(s, Inches(7.11), Inches(2.62), Inches(5.5), Inches(2),
                [("Bring your own schema. ", "Upload an ontology (e.g. SaaS / domain model)."),
                 ("Smart mapping. ", "Objects, flows & Apex matched to your concepts."),
                 ("Grounded edges. ", "Relationships emitted only where metadata supports them.")],
                size=12, gap=7)

    # Hybrid + viewer strip
    add_round_rect(s, Inches(0.5), Inches(4.75), Inches(6.0), Inches(1.85), BRAND, radius=0.05)
    add_text(s, Inches(0.78), Inches(4.88), Inches(5.5), Inches(0.4),
             [[R("RULES + AI (HYBRID)", 13, ACCENT_LIGHT, True)]])
    add_bullets(s, Inches(0.78), Inches(5.32), Inches(5.5), Inches(1.2),
                [("Agreement boosts confidence ", "(noisy-OR)."),
                 ("AI proposes new ", "BUSINESS_RELATED edges."),
                 ("Rules-only fallback ", "if AI is off.")],
                size=11.5, gap=5, color=LIGHT, lead_color=ACCENT_LIGHT)

    add_round_rect(s, Inches(6.83), Inches(4.75), Inches(6.0), Inches(1.85), PANEL, radius=0.05)
    add_text(s, Inches(7.11), Inches(4.88), Inches(5.5), Inches(0.4),
             [[R("KNOWLEDGE GRAPH VIEWER", 13, BRAND_DARK, True)]])
    add_bullets(s, Inches(7.11), Inches(5.32), Inches(5.5), Inches(1.2),
                [("Neo4j-style canvas ", "with force layout & legend."),
                 ("Colour & weight ", "encode type and confidence."),
                 ("Inspector ", "shows provenance + rationale per node/edge.")],
                size=11.5, gap=5)
    footer(s, 7)
    return s


# ---------------------------------------------------------------------------
# Slide 7 — Confidence metric
# ---------------------------------------------------------------------------
def slide_confidence(prs):
    s = blank_slide(prs)
    section_header(s, 7, "How Confidence Is Calculated",
                   "Every edge carries a trustworthy, traceable certainty score")

    add_text(s, Inches(0.5), Inches(1.35), Inches(12.3), Inches(0.6),
             [[R("Each relationship gets a single ", 14, INK),
               R("confidence score (0\u20131)", 14, BRAND, True),
               R(" built in three layers \u2014 so leadership can trust what the "
                 "graph asserts.", 14, INK)]], line_spacing=1.05)

    # Three layer columns
    layers = [
        ("LAYER 1  \u2022  RULE ENGINE", BRAND,
         "Deterministic, from metadata", [
            ("Explicit facts ", "lock at 1.0 (HAS_FIELD, REFERENCES, GRANTS_ACCESS)."),
            ("Inferred links ", "from name/keyword token overlap."),
            ("Formula ", "min(0.85, base + (overlap\u22121)\u00d70.15)."),
         ]),
        ("LAYER 2  \u2022  AI SCORING", GOLD,
         "Probabilistic, conservative", [
            ("Soft edges only ", "AUTOMATES, OPERATES_ON, BUSINESS_RELATED."),
            ("Model rates ", "certainty with a short rationale."),
            ("Sanitised ", "clamped 0\u20131, >0.85 reserved for strong evidence."),
         ]),
        ("LAYER 3  \u2022  HYBRID MERGE", ACCENT,
         "Final blended score", [
            ("Noisy-OR ", "1\u2212(1\u2212rule)\u00d7(1\u2212ai) when both agree."),
            ("Agreement ", "raises confidence; capped at 0.99."),
            ("AI-only edges ", "accepted but capped at 0.90."),
         ]),
    ]
    cx = 0.5
    cw = 4.06
    for (title, color, sub, items) in layers:
        add_round_rect(s, Inches(cx), Inches(2.05), Inches(cw), Inches(2.95), PANEL, radius=0.04)
        add_rect(s, Inches(cx), Inches(2.05), Inches(cw), Inches(0.7), color)
        add_text(s, Inches(cx + 0.1), Inches(2.12), Inches(cw - 0.2), Inches(0.6),
                 [[R(title, 12, LIGHT, True)], [R(sub, 10.5, LIGHT, italic=True)]],
                 align=PP_ALIGN.CENTER, anchor=MSO_ANCHOR.MIDDLE, space_after=1,
                 line_spacing=1.0)
        add_bullets(s, Inches(cx + 0.25), Inches(2.95), Inches(cw - 0.45), Inches(2),
                    list(items), size=11, gap=7, lead_color=color)
        if cx < 8:
            ar = s.shapes.add_shape(MSO_SHAPE.RIGHT_ARROW, Inches(cx + cw - 0.04),
                                    Inches(3.35), Inches(0.22), Inches(0.3))
            ar.shadow.inherit = False
            _set_fill(ar, MUTED)
        cx += cw + 0.07

    # Ceiling summary (left) + tiers (right)
    add_round_rect(s, Inches(0.5), Inches(5.2), Inches(7.5), Inches(1.45), PANEL_2, radius=0.05)
    add_text(s, Inches(0.78), Inches(5.32), Inches(7), Inches(0.4),
             [[R("SCORE CEILINGS \u2014 inference never fakes certainty", 12.5, BRAND_DARK, True)]])
    add_bullets(s, Inches(0.78), Inches(5.74), Inches(7.0), Inches(0.9),
                [("Explicit / structural fact \u2192 1.00", ""),
                 ("Inferred + AI hybrid \u2192 0.99   |   Inferred only \u2192 0.85", ""),
                 ("AI-only proposal \u2192 0.90", "")],
                size=11.5, gap=4)

    add_round_rect(s, Inches(8.33), Inches(5.2), Inches(4.5), Inches(1.45), BRAND, radius=0.05)
    add_text(s, Inches(8.6), Inches(5.32), Inches(4), Inches(0.4),
             [[R("VISUAL TIERS", 12.5, ACCENT_LIGHT, True)]])
    add_bullets(s, Inches(8.6), Inches(5.74), Inches(4.0), Inches(0.9),
                [("High \u2265 0.8 ", "\u2014 thick, solid line"),
                 ("Medium \u2265 0.5 ", "\u2014 standard weight"),
                 ("Low < 0.5 ", "\u2014 thin, faded line")],
                size=11.5, gap=4, color=LIGHT, lead_color=ACCENT_LIGHT)
    footer(s, 8)
    return s


# ---------------------------------------------------------------------------
# Slide 8 — Closing / roadmap
# ---------------------------------------------------------------------------
def slide_closing(prs):
    s = blank_slide(prs)
    add_rect(s, 0, 0, SLIDE_W, SLIDE_H, BRAND_DARK)
    add_rect(s, 0, 0, Inches(0.35), SLIDE_H, ACCENT)
    add_text(s, Inches(0.8), Inches(1.0), Inches(11.5), Inches(0.5),
             [[R("WHERE WE ARE", 13, ACCENT_LIGHT, True)]])
    add_text(s, Inches(0.8), Inches(1.5), Inches(11.5), Inches(1.0),
             [[R("A working pipeline, end to end.", 34, LIGHT, True, font=FONT_LIGHT)]])

    # status cards
    items = [
        ("Live & Working", "Ingest (ZIP + live org), parse to JSON, build the "
         "graph with default & custom ontologies, AI enrichment, and the viewer."),
        ("The Value", "Org documentation that used to take weeks is produced in "
         "minutes \u2014 navigable, queryable, and traceable to source."),
        ("What's Next", "Canonical contract, deeper relationship inference, "
         "Metafore layer classification, validation, and auto-generated BRD."),
    ]
    cy = 2.8
    for (t, d) in items:
        add_round_rect(s, Inches(0.8), Inches(cy), Inches(11.73), Inches(1.15),
                       RGBColor(0x16, 0x39, 0x3A), radius=0.06)
        add_rect(s, Inches(0.8), Inches(cy), Inches(0.12), Inches(1.15), ACCENT)
        add_text(s, Inches(1.15), Inches(cy + 0.12), Inches(3.0), Inches(0.9),
                 [[R(t, 16, ACCENT_LIGHT, True)]], anchor=MSO_ANCHOR.MIDDLE)
        add_text(s, Inches(4.3), Inches(cy + 0.12), Inches(8.0), Inches(0.9),
                 [[R(d, 13, LIGHT)]], anchor=MSO_ANCHOR.MIDDLE, line_spacing=1.1)
        cy += 1.32

    add_text(s, Inches(0.8), Inches(6.95), Inches(11.5), Inches(0.4),
             [[R("Metafore  \u2022  Salesforce Metadata \u2192 Knowledge Graph  \u2022  "
                 "Product & Engineering", 11, MUTED)]])
    return s


# ---------------------------------------------------------------------------
def main():
    prs = Presentation()
    prs.slide_width = SLIDE_W
    prs.slide_height = SLIDE_H

    slide_title(prs)
    slide_intro(prs)
    slide_zip(prs)
    slide_live(prs)
    slide_arch(prs)
    slide_parsed(prs)
    slide_kg(prs)
    slide_confidence(prs)
    slide_closing(prs)

    out = os.path.join(os.path.dirname(os.path.abspath(__file__)),
                       "Metafore_Leadership_Overview.pptx")
    prs.save(out)
    print(f"Saved: {out}")


if __name__ == "__main__":
    main()
