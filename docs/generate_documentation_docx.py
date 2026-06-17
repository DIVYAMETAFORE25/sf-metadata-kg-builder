"""
Generates a polished, presentation-ready Word document describing the overall
architecture and technical logic of the Metafore Salesforce Metadata -> Knowledge
Graph application.

Run:  python docs/generate_documentation_docx.py
Output: docs/Metafore_Architecture_and_Technical_Guide.docx
"""

from __future__ import annotations

import os

from docx import Document
from docx.enum.section import WD_SECTION
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml.ns import qn
from docx.oxml import OxmlElement
from docx.shared import Pt, RGBColor, Inches

# ---------------------------------------------------------------------------
# Brand palette (Metafore teal)
# ---------------------------------------------------------------------------
BRAND = RGBColor(0x1A, 0x64, 0x65)        # teal 600
BRAND_DARK = RGBColor(0x10, 0x3F, 0x40)   # deep teal
ACCENT = RGBColor(0x0E, 0x93, 0x84)       # teal accent
INK = RGBColor(0x1F, 0x2A, 0x2B)          # near-black text
MUTED = RGBColor(0x5B, 0x6B, 0x6C)        # muted grey
LIGHT = RGBColor(0xFF, 0xFF, 0xFF)
TABLE_HEADER_BG = "1A6465"
ZEBRA_BG = "EEF4F4"

FONT = "Calibri"


# ---------------------------------------------------------------------------
# Low-level helpers
# ---------------------------------------------------------------------------
def set_cell_bg(cell, hex_color: str):
    tc_pr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), hex_color)
    tc_pr.append(shd)


def set_cell_margins(cell, top=60, bottom=60, left=110, right=110):
    tc_pr = cell._tc.get_or_add_tcPr()
    margins = OxmlElement("w:tcMar")
    for tag, val in (("top", top), ("bottom", bottom), ("start", left), ("end", right)):
        node = OxmlElement(f"w:{tag}")
        node.set(qn("w:w"), str(val))
        node.set(qn("w:type"), "dxa")
        margins.append(node)
    tc_pr.append(margins)


def style_run(run, size=11, bold=False, color=INK, italic=False, font=FONT):
    run.font.name = font
    run.font.size = Pt(size)
    run.font.bold = bold
    run.font.italic = italic
    run.font.color.rgb = color


def add_paragraph(doc, text="", size=11, bold=False, color=INK, italic=False,
                  space_after=6, space_before=0, align=None, line=1.15):
    p = doc.add_paragraph()
    p.paragraph_format.space_after = Pt(space_after)
    p.paragraph_format.space_before = Pt(space_before)
    p.paragraph_format.line_spacing = line
    if align is not None:
        p.alignment = align
    if text:
        r = p.add_run(text)
        style_run(r, size=size, bold=bold, color=color, italic=italic)
    return p


def add_bullet(doc, runs, size=11, level=0):
    """runs: list of (text, bold) tuples, or a plain string."""
    p = doc.add_paragraph(style="List Bullet")
    p.paragraph_format.space_after = Pt(3)
    p.paragraph_format.line_spacing = 1.12
    if level:
        p.paragraph_format.left_indent = Inches(0.5 + 0.25 * level)
    if isinstance(runs, str):
        runs = [(runs, False)]
    for text, bold in runs:
        r = p.add_run(text)
        style_run(r, size=size, bold=bold, color=INK if not bold else BRAND_DARK)
    return p


def add_numbered(doc, runs, size=11):
    p = doc.add_paragraph(style="List Number")
    p.paragraph_format.space_after = Pt(3)
    p.paragraph_format.line_spacing = 1.12
    if isinstance(runs, str):
        runs = [(runs, False)]
    for text, bold in runs:
        r = p.add_run(text)
        style_run(r, size=size, bold=bold, color=INK if not bold else BRAND_DARK)
    return p


def add_heading(doc, text, level=1):
    sizes = {1: 18, 2: 14, 3: 12}
    colors = {1: BRAND, 2: BRAND_DARK, 3: ACCENT}
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(16 if level == 1 else 12)
    p.paragraph_format.space_after = Pt(6)
    p.paragraph_format.keep_with_next = True
    r = p.add_run(text)
    style_run(r, size=sizes[level], bold=True, color=colors[level])
    if level == 1:
        # bottom border rule under H1
        pPr = p._p.get_or_add_pPr()
        pbdr = OxmlElement("w:pBdr")
        bottom = OxmlElement("w:bottom")
        bottom.set(qn("w:val"), "single")
        bottom.set(qn("w:sz"), "10")
        bottom.set(qn("w:space"), "4")
        bottom.set(qn("w:color"), "1A6465")
        pbdr.append(bottom)
        pPr.append(pbdr)
    return p


def add_code_block(doc, code: str):
    """Monospace block with a light shaded background."""
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(4)
    p.paragraph_format.space_after = Pt(8)
    p.paragraph_format.line_spacing = 1.0
    p.paragraph_format.left_indent = Inches(0.05)
    # shading on the paragraph
    pPr = p._p.get_or_add_pPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:fill"), "F1F5F5")
    pPr.append(shd)
    border = OxmlElement("w:pBdr")
    for side in ("top", "bottom", "left", "right"):
        b = OxmlElement(f"w:{side}")
        b.set(qn("w:val"), "single")
        b.set(qn("w:sz"), "6")
        b.set(qn("w:space"), "6")
        b.set(qn("w:color"), "CBD5D5")
        border.append(b)
    pPr.append(border)
    r = p.add_run(code)
    style_run(r, size=9.5, color=RGBColor(0x16, 0x3A, 0x3A), font="Consolas")
    return p


def add_table(doc, headers, rows, col_widths=None, font_size=10):
    table = doc.add_table(rows=1, cols=len(headers))
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    table.autofit = True
    table.style = "Table Grid"

    hdr = table.rows[0].cells
    for i, h in enumerate(headers):
        set_cell_bg(hdr[i], TABLE_HEADER_BG)
        set_cell_margins(hdr[i])
        para = hdr[i].paragraphs[0]
        para.paragraph_format.space_after = Pt(0)
        run = para.add_run(h)
        style_run(run, size=font_size, bold=True, color=LIGHT)

    for ri, row in enumerate(rows):
        cells = table.add_row().cells
        for ci, val in enumerate(row):
            if ri % 2 == 1:
                set_cell_bg(cells[ci], ZEBRA_BG)
            set_cell_margins(cells[ci])
            para = cells[ci].paragraphs[0]
            para.paragraph_format.space_after = Pt(0)
            para.paragraph_format.line_spacing = 1.05
            # allow simple bold marker **text**
            text = str(val)
            run = para.add_run(text)
            bold = ci == 0 and headers and headers[0] != ""
            style_run(run, size=font_size, bold=False, color=INK)

    if col_widths:
        for i, w in enumerate(col_widths):
            for row in table.rows:
                row.cells[i].width = Inches(w)
    return table


def add_callout(doc, title, body, color_bg="EAF3F2", bar="1A6465"):
    table = doc.add_table(rows=1, cols=1)
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    cell = table.rows[0].cells[0]
    set_cell_bg(cell, color_bg)
    set_cell_margins(cell, top=120, bottom=120, left=160, right=160)
    # left accent bar
    tc_pr = cell._tc.get_or_add_tcPr()
    borders = OxmlElement("w:tcBorders")
    left = OxmlElement("w:left")
    left.set(qn("w:val"), "single")
    left.set(qn("w:sz"), "28")
    left.set(qn("w:space"), "0")
    left.set(qn("w:color"), bar)
    borders.append(left)
    tc_pr.append(borders)

    p = cell.paragraphs[0]
    p.paragraph_format.space_after = Pt(2)
    r = p.add_run(title)
    style_run(r, size=11, bold=True, color=BRAND_DARK)
    if body:
        p2 = cell.add_paragraph()
        p2.paragraph_format.space_after = Pt(0)
        r2 = p2.add_run(body)
        style_run(r2, size=10.5, color=INK)
    doc.add_paragraph().paragraph_format.space_after = Pt(4)
    return table


def add_page_number_field(paragraph):
    run = paragraph.add_run()
    fldChar1 = OxmlElement("w:fldChar")
    fldChar1.set(qn("w:fldCharType"), "begin")
    instrText = OxmlElement("w:instrText")
    instrText.set(qn("xml:space"), "preserve")
    instrText.text = "PAGE"
    fldChar2 = OxmlElement("w:fldChar")
    fldChar2.set(qn("w:fldCharType"), "end")
    run._r.append(fldChar1)
    run._r.append(instrText)
    run._r.append(fldChar2)
    style_run(run, size=9, color=MUTED)


# ---------------------------------------------------------------------------
# Document construction
# ---------------------------------------------------------------------------
def build():
    doc = Document()

    # Base style
    normal = doc.styles["Normal"]
    normal.font.name = FONT
    normal.font.size = Pt(11)
    normal.font.color.rgb = INK

    section = doc.sections[0]
    section.top_margin = Inches(0.9)
    section.bottom_margin = Inches(0.9)
    section.left_margin = Inches(1.0)
    section.right_margin = Inches(1.0)

    # ---- Footer with page number ----
    footer = section.footer
    fp = footer.paragraphs[0]
    fp.alignment = WD_ALIGN_PARAGRAPH.CENTER
    fr = fp.add_run("Metafore — Salesforce Metadata → Knowledge Graph  ·  ")
    style_run(fr, size=9, color=MUTED)
    add_page_number_field(fp)

    # =====================================================================
    # COVER
    # =====================================================================
    for _ in range(3):
        doc.add_paragraph()
    add_paragraph(doc, "METAFORE", size=12, bold=True, color=ACCENT,
                  align=WD_ALIGN_PARAGRAPH.CENTER, space_after=2)
    add_paragraph(doc, "Salesforce Metadata → Knowledge Graph", size=30, bold=True,
                  color=BRAND, align=WD_ALIGN_PARAGRAPH.CENTER, space_after=4)
    add_paragraph(doc, "Architecture & Technical Guide", size=18, bold=False,
                  color=BRAND_DARK, align=WD_ALIGN_PARAGRAPH.CENTER, space_after=18)
    add_paragraph(doc,
                  "How the application turns raw Salesforce org metadata into a "
                  "typed, confidence-scored knowledge graph — and how an uploaded "
                  "ontology can act as the blueprint for that graph.",
                  size=12, color=MUTED, align=WD_ALIGN_PARAGRAPH.CENTER, space_after=26,
                  italic=True, line=1.3)

    meta = add_table(
        doc,
        headers=["", ""],
        rows=[
            ["Document", "Architecture & Technical Guide"],
            ["Product", "Metafore Knowledge Fabric"],
            ["Audience", "Engineers, architects, product & presentation use"],
            ["Version", "2.0"],
            ["Date", "June 2026"],
            ["Status", "Active development"],
        ],
        col_widths=[1.6, 4.2],
        font_size=10.5,
    )
    # hide header row of the meta table
    meta.rows[0]._tr.getparent().remove(meta.rows[0]._tr)

    doc.add_page_break()

    # =====================================================================
    # TABLE OF CONTENTS (manual)
    # =====================================================================
    add_heading(doc, "Contents", level=1)
    toc = [
        "1.  Executive Summary",
        "2.  What the Application Does",
        "3.  System Architecture at a Glance",
        "4.  Technology Stack",
        "5.  The Processing Pipeline",
        "6.  Stage 1 — Metadata Parser",
        "7.  Stage 5 — Knowledge Graph Builder (Rule Engine)",
        "8.  Confidence Scoring Model",
        "9.  LLM Enrichment & Hybrid Merge",
        "10. Custom Ontology Import",
        "11. Ontology-as-Blueprint Graph Construction",
        "12. The Graph Ontology (Schema)",
        "13. Front-End & State Management",
        "14. Deployment & Operations",
        "15. Security & Privacy",
        "16. Extensibility & Roadmap",
        "17. Glossary",
    ]
    for item in toc:
        p = add_paragraph(doc, item, size=11.5, color=INK, space_after=4)
        p.paragraph_format.left_indent = Inches(0.15)

    doc.add_page_break()

    # =====================================================================
    # 1. EXECUTIVE SUMMARY
    # =====================================================================
    add_heading(doc, "1. Executive Summary", level=1)
    add_paragraph(doc,
        "Metafore is a browser-based platform that transforms raw Salesforce org "
        "metadata into a structured, queryable knowledge graph. Salesforce metadata "
        "— spread across XML files, Apex classes, flows, and permission configurations "
        "— already encodes an organisation's business architecture. That picture is "
        "hidden inside file structures, naming conventions, and implicit relationships. "
        "Metafore surfaces it.")
    add_paragraph(doc,
        "The application is organised as a seven-stage pipeline. Each stage has one "
        "well-scoped responsibility, and the output of one stage is the input contract "
        "for the next. The two fully-engineered stages today are the Metadata Parser "
        "(Stage 1) and the Knowledge Graph Builder (Stage 5), the latter combining a "
        "deterministic rule engine with optional Large Language Model (LLM) enrichment.")
    add_callout(doc,
        "Key idea",
        "The graph is always built FROM the metadata. An optionally-uploaded ontology "
        "is never the graph itself — it is a blueprint that classifies the metadata "
        "artifacts and tells the builder which relationships should exist between them.")

    # =====================================================================
    # 2. WHAT THE APP DOES
    # =====================================================================
    add_heading(doc, "2. What the Application Does", level=1)
    add_paragraph(doc, "In a single browser session a user can:")
    add_bullet(doc, [("Upload ", True), ("a Salesforce source bundle (force-app.zip) or a folder of loose metadata files.", False)])
    add_bullet(doc, [("Parse ", True), ("the bundle locally into typed records: objects, fields, record types, flows, Apex classes, permission sets, and profiles.", False)])
    add_bullet(doc, [("Generate ", True), ("a typed knowledge graph of nodes and edges, each carrying a confidence score and a provenance/derivation source.", False)])
    add_bullet(doc, [("Enhance with AI ", True), ("(optional) to score and propose business relationships using an LLM, merged back via a hybrid noisy-OR blend.", False)])
    add_bullet(doc, [("Import a custom ontology ", True), ("(Turtle / RDF-XML / JSON-LD) and use it as the blueprint that shapes the final graph.", False)])
    add_bullet(doc, [("Explore & export ", True), ("the graph in a Neo4j-style interactive canvas, and download it as JSON.", False)])
    add_paragraph(doc,
        "All parsing runs in the browser; no metadata leaves the machine. Only the "
        "optional AI enrichment makes a server call, and that call goes to the app's "
        "own proxy — never directly to the model provider with a browser-held key.",
        italic=True, color=MUTED, space_before=4)

    # =====================================================================
    # 3. ARCHITECTURE AT A GLANCE
    # =====================================================================
    add_heading(doc, "3. System Architecture at a Glance", level=1)
    add_paragraph(doc,
        "The system has three logical tiers: a client-side single-page application "
        "(where all parsing and graph building happens), a thin server-side enrichment "
        "proxy (which keeps the LLM API key secret), and the model provider.")
    add_code_block(doc,
        "┌──────────────────────────── Browser (React SPA) ─────────────────────────────┐\n"
        "│                                                                              │\n"
        "│   Upload ──▶ PipelineContext ──▶ Parser lib ──▶ Graph builder ──▶ Canvas     │\n"
        "│   (.zip /    (status, metadata,   (load.ts,      (builder.ts,     (SVG, force  │\n"
        "│    folder)    ontology)            parser.ts)     ontology.ts)     layout)     │\n"
        "│                     │                                  │                       │\n"
        "│                     │  custom ontology (.ttl/.rdf/.jsonld)                     │\n"
        "│                     ▼                                  ▼                       │\n"
        "│           ontology-import lib                 hybrid.ts (merge LLM edges)      │\n"
        "└───────────────────────────────────┬──────────────────────────────────────────┘\n"
        "                                     │  POST /api/...  (only on \"Enhance with AI\")\n"
        "                          ┌──────────▼───────────┐         ┌────────────────────┐\n"
        "                          │  Enrichment proxy    │ ───────▶│  LLM provider      │\n"
        "                          │  (Node, holds key)   │         │  (OpenAI / Claude) │\n"
        "                          └──────────────────────┘         └────────────────────┘")
    add_paragraph(doc,
        "In production both the static frontend (served by nginx) and the proxy run as "
        "Docker containers; nginx proxies /api/* to the proxy service.", space_before=4)

    # =====================================================================
    # 4. TECH STACK
    # =====================================================================
    add_heading(doc, "4. Technology Stack", level=1)
    add_table(doc,
        headers=["Concern", "Choice", "Why"],
        rows=[
            ["UI framework", "React 18", "Component model fits tabbed tables and context-driven state"],
            ["Language", "TypeScript 5.6 (strict)", "Non-trivial parser contracts caught at compile time"],
            ["Build tool", "Vite 6", "Sub-second HMR; native ESM; Rollup production build"],
            ["Styling", "Tailwind CSS v4", "Utility-first; design tokens via theme.css"],
            ["Routing", "React Router v6", "Declarative route tree with SPA fallback"],
            ["XML parsing", "fast-xml-parser v4", "Reliable handling of Salesforce XML"],
            ["Zip extraction", "JSZip v3", "In-browser bundle extraction (async)"],
            ["Icons", "lucide-react", "Tree-shakeable stroke icon set"],
            ["Enrichment proxy", "Node http + provider SDK", "Keeps the API key server-side"],
            ["Packaging", "Docker + nginx", "Static frontend + /api proxy"],
        ],
        col_widths=[1.7, 1.9, 3.0],
    )

    # =====================================================================
    # 5. PIPELINE
    # =====================================================================
    add_heading(doc, "5. The Processing Pipeline", level=1)
    add_paragraph(doc,
        "Each stage produces a stable, typed output that is the input contract for the "
        "next. Stages can be re-run independently. The status column reflects the "
        "current implementation.")
    add_table(doc,
        headers=["Stage", "Name", "Responsibility", "Status"],
        rows=[
            ["1", "Metadata Parser", "Extract typed artifact records from raw files", "Implemented"],
            ["2", "Canonical JSON Builder", "Platform-neutral metadata contract", "Planned"],
            ["3", "Relationship Inference", "Explicit + inferred relationships with confidence", "Planned"],
            ["4", "Metafore Classifier", "Map artifacts to architecture layers", "Planned"],
            ["5", "Knowledge Graph Builder", "Typed nodes & edges + optional LLM + ontology", "Implemented"],
            ["6", "Graph Validator", "Consistency & completeness checks", "Planned"],
            ["7", "BRD View Generator", "Business requirements draft from the graph", "Planned"],
        ],
        col_widths=[0.6, 1.9, 3.3, 1.0],
    )

    # =====================================================================
    # 6. STAGE 1 PARSER
    # =====================================================================
    add_heading(doc, "6. Stage 1 — Metadata Parser", level=1)
    add_paragraph(doc,
        "The parser library (src/lib/parser/) is a pure TypeScript module with no React "
        "dependency, so it could run in Node or a Web Worker too. It is organised in "
        "three layers:")
    add_bullet(doc, [("load.ts — ", True), ("file loading. Extracts relevant files from a .zip (JSZip) or reads a multi-file selection; detects zips by extension and MIME type.", False)])
    add_bullet(doc, [("parser.ts — ", True), ("classification + per-type parsers + orchestrator. Each file is classified by extension first, then dispatched to the correct parser.", False)])
    add_bullet(doc, [("types.ts — ", True), ("the contract layer: all interfaces for ParsedMetadata and its nested record types.", False)])

    add_heading(doc, "6.1 File classification", level=2)
    add_paragraph(doc,
        "The first decision for every file is its FileKind, determined purely by "
        "extension — no content sniffing. Unknown files are counted as skipped; files "
        "that fail parsing emit a typed, severity-graded warning rather than failing "
        "silently.")
    add_code_block(doc,
        'type FileKind =\n'
        '  | "object" | "field" | "recordType" | "flow"\n'
        '  | "apexClass" | "apexMeta" | "permissionSet" | "profile" | "unknown"')

    add_heading(doc, "6.2 Parsing strategies", level=2)
    add_table(doc,
        headers=["Artifact", "Source", "Strategy"],
        rows=[
            ["Objects / Fields / Record types", "*.xml", "fast-xml-parser (attributes ignored, tag values typed)"],
            ["Flows", "*.flow / *.flow-meta.xml", "XML parse of decisions, assignments, record ops, trigger object"],
            ["Apex classes", "*.cls", "Targeted regular expressions (no full Apex grammar)"],
            ["Permission sets / Profiles", "*.xml", "XML parse of object/field/user permissions"],
        ],
        col_widths=[2.4, 1.9, 2.5],
    )
    add_paragraph(doc, "Apex extraction (regex-based) captures:", space_before=4)
    add_bullet(doc, "SOQL object references via FROM <Object> and custom-object __c patterns")
    add_bullet(doc, "Standard-object references against a curated list of ~18 standard objects")
    add_bullet(doc, "Business and integration keywords against curated term lists")
    add_bullet(doc, "Test-class detection (@isTest / testMethod) and a logicCategory priority cascade (Trigger → Integration → Scoring → Calculation → Provisioning → Service)")

    add_heading(doc, "6.3 Cross-artifact validation & output", level=2)
    add_paragraph(doc,
        "After all files are parsed, a post-processing pass checks every field's "
        "reference target against the parsed object set. Unresolved targets emit a "
        "MISSING_RELATIONSHIP_TARGET warning (severity medium). All top-level arrays are "
        "sorted alphabetically so the JSON output is deterministic for the same input.")
    add_paragraph(doc, "The output contract, ParsedMetadata, contains:", space_before=2)
    add_code_block(doc,
        "interface ParsedMetadata {\n"
        "  org: { source; extractionMode; apiVersion; bundleName?; parsedAt; parserVersion }\n"
        "  objects[]; fields[]; recordTypes[]; flows[]; apexClasses[];\n"
        "  permissionSets[]; profiles[];\n"
        "  warnings[];   // typed + severity-graded\n"
        "  stats: { filesScanned; filesParsed; filesSkipped; durationMs; extractionMode }\n"
        "}")

    # =====================================================================
    # 7. STAGE 5 RULE ENGINE
    # =====================================================================
    add_heading(doc, "7. Stage 5 — Knowledge Graph Builder (Rule Engine)", level=1)
    add_paragraph(doc,
        "The deterministic builder (src/lib/graph/builder.ts) turns ParsedMetadata into "
        "a typed graph. It emits explicit/structural edges at full confidence and "
        "rule-inferred business edges at lower confidence with a human-readable evidence "
        "string.")
    add_heading(doc, "7.1 Node creation", level=2)
    add_bullet(doc, "Every object → an Object node; every field (optional) → a Field node with a HAS_FIELD edge")
    add_bullet(doc, "Record types, flows, Apex classes, permission sets and profiles each become their own typed node")
    add_heading(doc, "7.2 Edge derivation", level=2)
    add_bullet(doc, [("Explicit links — ", True), ("a field's Lookup/Master-Detail referenceTo (REFERENCES), a flow's triggerObject (AUTOMATES), an Apex class's referencedObjects (OPERATES_ON), and object permissions (GRANTS_ACCESS) — all at confidence 1.0.", False)])
    add_bullet(doc, [("Inferred links — ", True), ("when no explicit link exists, the builder tokenises names/keywords and links to the object with the highest token overlap, at a lower confidence (see §8).", False)])

    # =====================================================================
    # 8. CONFIDENCE
    # =====================================================================
    add_heading(doc, "8. Confidence Scoring Model", level=1)
    add_paragraph(doc,
        "Every edge carries a single confidence value in [0, 1], produced in up to three "
        "layers. The derivation field records how the edge reached its score.")
    add_table(doc,
        headers=["derivation", "Meaning", "Scoring"],
        rows=[
            ["explicit", "Declared directly in metadata", "Locked at 1.0"],
            ["structural", "Schema containment (e.g. HAS_FIELD)", "Locked (no LLM boost)"],
            ["inferred", "Name/keyword token-overlap heuristic", "Boostable by LLM"],
            ["llm", "Proposed entirely by the LLM", "Capped (≤ 0.90)"],
            ["hybrid", "Rule edge confirmed by the LLM", "Noisy-OR blend"],
        ],
        col_widths=[1.4, 2.7, 2.7],
    )
    add_heading(doc, "8.1 Base confidence per edge type", level=2)
    add_table(doc,
        headers=["Edge type", "Base", "Rationale"],
        rows=[
            ["HAS_FIELD", "1.0", "Field always belongs to its object"],
            ["REFERENCES", "1.0", "Lookup/Master-Detail referenceTo is explicit"],
            ["RECORD_TYPE_OF", "1.0", "Record-type membership is structural"],
            ["GRANTS_ACCESS", "1.0", "Profile / permission-set grants are explicit"],
            ["BUSINESS_RELATED", "0.6", "Soft semantic link (LLM-oriented type)"],
            ["AUTOMATES", "0.5", "Flow → Object may need inference"],
            ["OPERATES_ON", "0.4", "Apex → Object frequently needs inference"],
        ],
        col_widths=[2.1, 0.9, 3.8],
    )
    add_heading(doc, "8.2 Inferred-link formula", level=2)
    add_code_block(doc,
        "confidence = min(0.85, baseConfidence + (overlap − 1) × 0.15)\n\n"
        "  baseConfidence : 0.5 for flows (AUTOMATES), 0.4 for Apex (OPERATES_ON)\n"
        "  overlap        : count of shared name/keyword tokens with the object\n"
        "  0.15           : increment per additional matching token\n"
        "  0.85           : hard ceiling — inference never reaches certainty")

    # =====================================================================
    # 9. LLM ENRICHMENT
    # =====================================================================
    add_heading(doc, "9. LLM Enrichment & Hybrid Merge", level=1)
    add_paragraph(doc,
        "AI enrichment is optional and on-demand. When the user clicks “Enhance with "
        "AI”, the app sends a compact payload — the object/flow/apex inventory plus the "
        "rule engine's current business-edge candidates — to its own proxy, which "
        "forwards a single request to the configured model (OpenAI, with a Claude "
        "fallback). The browser never holds the API key.")
    add_heading(doc, "9.1 Merge rules", level=2)
    add_numbered(doc, [("Agreement → hybrid. ", True), ("If the LLM confirms a rule edge, it becomes hybrid and its confidence is boosted via noisy-OR: 1 − (1 − a)(1 − b). Explicit/structural edges stay locked at their certain value.", False)])
    add_numbered(doc, [("New edge → llm. ", True), ("An edge only the LLM proposes is added at the model's stated confidence, capped at 0.90 so it never outranks a metadata-confirmed link.", False)])
    add_numbered(doc, [("No mention → kept. ", True), ("Rule edges the LLM did not mention are left untouched (graceful fallback).", False)])
    add_callout(doc,
        "Why noisy-OR?",
        "Two independent signals (deterministic rules and a language model) agreeing on "
        "the same relationship should increase certainty. Noisy-OR combines them so "
        "agreement raises confidence without ever exceeding 1.0.",
        color_bg="F3F0EA", bar="0E9384")

    # =====================================================================
    # 10. ONTOLOGY IMPORT
    # =====================================================================
    add_heading(doc, "10. Custom Ontology Import", level=1)
    add_paragraph(doc,
        "Users can upload an ontology file (Turtle .ttl, RDF/XML .rdf/.owl, or JSON-LD "
        ".jsonld). The dependency-free parser (src/lib/ontology-import/) extracts two "
        "complementary views:")
    add_bullet(doc, [("Schema (TBox) — ", True), ("owl:Class / rdfs:Class declarations and owl:ObjectProperty / owl:DatatypeProperty definitions with their domain and range.", False)])
    add_bullet(doc, [("Instances (ABox) — ", True), ("named individuals (e.g. skos:Concept instances, reified mappings) plus every IRI→IRI relationship between them (sourceConcept, targetConstruct, SKOS closeMatch/broadMatch/relatedMatch, etc.).", False)])
    add_paragraph(doc,
        "The ABox extraction is what lets instance-heavy ontologies — crosswalks and "
        "concept schemes — render as the rich graph they actually describe, instead of "
        "just their three or four schema classes. The Ontology page shows both: a schema "
        "map and a full instance graph in an interactive canvas.", space_before=2)
    add_callout(doc,
        "Worked example",
        "A Salesforce→SaaS crosswalk TTL whose schema is only Mapping / Concept / Class "
        "expands to 232 individuals and 248 relationships once its ABox is ingested "
        "(76 sourceConcept, 155 targetConstruct, plus SKOS match links).",
        color_bg="EAF3F2", bar="1A6465")

    # =====================================================================
    # 11. ONTOLOGY AS BLUEPRINT
    # =====================================================================
    add_heading(doc, "11. Ontology-as-Blueprint Graph Construction", level=1)
    add_paragraph(doc,
        "When a custom ontology is present, the final knowledge graph is still built FROM "
        "the metadata — the ontology is used only as a blueprint. This is the central "
        "design principle of the feature.")
    add_paragraph(doc,
        "buildGraphWithOntologyBlueprint(ontology, metadata, options) works as follows:",
        bold=False, space_before=2)
    add_numbered(doc, [("Start from the real metadata graph. ", True), ("It first runs the standard rule engine so the nodes are the Salesforce artifacts (objects, fields, flows, Apex, security).", False)])
    add_numbered(doc, [("Classify each object. ", True), ("Every Object node is matched to the closest ontology class by token overlap; the class label and IRI are attached to the node (ontologyClass / ontologyClassIri) for the inspector and downstream use.", False)])
    add_numbered(doc, [("Add blueprint relationships. ", True), ("For each ontology object property (domainClass → rangeClass), a BUSINESS_RELATED edge is added between the metadata objects whose classes match that domain and range — the blueprint says which objects should be related and how.", False)])
    add_paragraph(doc,
        "If no ontology is uploaded, the builder falls back to the built-in Salesforce "
        "ontology. The metadata graph is never replaced — the ontology only annotates and "
        "links it.", space_before=2, italic=True, color=MUTED)
    add_table(doc,
        headers=["Mode", "Nodes", "Edges", "Builder"],
        rows=[
            ["No ontology", "Metadata artifacts", "Built-in ontology rules + LLM", "buildKnowledgeGraph"],
            ["Ontology uploaded", "Metadata artifacts", "Rules + ontology-blueprint links", "buildGraphWithOntologyBlueprint"],
            ["Ontology page preview", "Ontology individuals", "Ontology relationships", "buildOntologyInstanceGraph"],
        ],
        col_widths=[1.8, 1.7, 2.0, 2.3],
        font_size=9.5,
    )

    # =====================================================================
    # 12. GRAPH ONTOLOGY (SCHEMA)
    # =====================================================================
    add_heading(doc, "12. The Graph Ontology (Schema)", level=1)
    add_paragraph(doc,
        "The built-in ontology (src/lib/graph/ontology.ts) is the single source of truth "
        "shared by the builder, the viewer legend and the inspector. It declares the "
        "node types and the relationship types allowed between them.")
    add_heading(doc, "12.1 Node types", level=2)
    add_table(doc,
        headers=["Type", "Represents"],
        rows=[
            ["Object", "Salesforce standard/custom object"],
            ["Field", "A field on an object"],
            ["RecordType", "A record-type variant of an object"],
            ["Flow", "An automation flow"],
            ["ApexClass", "An Apex class"],
            ["PermissionSet", "A permission set"],
            ["Profile", "A profile"],
        ],
        col_widths=[1.8, 4.2],
    )
    add_heading(doc, "12.2 Edge types", level=2)
    add_table(doc,
        headers=["Edge", "From → To", "Derivation"],
        rows=[
            ["HAS_FIELD", "Object → Field", "structural"],
            ["REFERENCES", "Field → Object", "explicit"],
            ["RECORD_TYPE_OF", "RecordType → Object", "explicit"],
            ["AUTOMATES", "Flow → Object", "inferred"],
            ["OPERATES_ON", "ApexClass → Object", "inferred"],
            ["GRANTS_ACCESS", "PermissionSet/Profile → Object", "explicit"],
            ["BUSINESS_RELATED", "Object → Object", "llm / blueprint"],
        ],
        col_widths=[2.1, 2.6, 1.9],
    )

    # =====================================================================
    # 13. FRONT END
    # =====================================================================
    add_heading(doc, "13. Front-End & State Management", level=1)
    add_paragraph(doc,
        "State is intentionally minimal. A single React context, PipelineContext, holds "
        "the cross-cutting session data; everything else is local component state. No "
        "external state library is used.")
    add_code_block(doc,
        "PipelineContext\n"
        "  status        : 'idle' | 'parsing' | 'ready' | 'error'\n"
        "  metadata      : ParsedMetadata | null\n"
        "  bundleName    : string | null\n"
        "  ontology      : ParsedOntology | null   // uploaded blueprint (shared)\n"
        "  parseFromFiles(files) ; setOntology(o) ; reset()")
    add_paragraph(doc,
        "The uploaded ontology lives in this shared context so the Ontology page and the "
        "Knowledge Graph page agree on the active blueprint. The graph canvas itself is a "
        "custom SVG renderer with a force-directed layout, pan/zoom, node dragging, and "
        "neighbour highlighting — a Neo4j-Browser-style experience.", space_before=2)
    add_heading(doc, "13.1 Key routes", level=2)
    add_table(doc,
        headers=["Route", "Page", "Purpose"],
        rows=[
            ["/", "Overview", "Pipeline dashboard & health"],
            ["/upload", "Upload", "Drag-and-drop metadata ingestion"],
            ["/parser", "MetadataParser", "Stage 1 results & JSON export"],
            ["/graph", "KnowledgeGraph", "Stage 5 graph (rules + LLM + blueprint)"],
            ["/ontology", "Ontology", "Import ontology; schema + instance graph"],
            ["/docs, /settings", "InfoPage", "Documentation & settings"],
        ],
        col_widths=[1.5, 1.9, 2.8],
    )

    # =====================================================================
    # 14. DEPLOYMENT
    # =====================================================================
    add_heading(doc, "14. Deployment & Operations", level=1)
    add_paragraph(doc,
        "The application ships as Docker containers via docker compose: a static "
        "frontend served by nginx and a Node enrichment proxy. nginx serves the SPA and "
        "proxies /api/* to the proxy service.")
    add_table(doc,
        headers=["Service", "URL", "Purpose"],
        rows=[
            ["web", "http://localhost:8080", "Static frontend (nginx) + /api proxy"],
            ["api", "http://localhost:8787", "LLM enrichment proxy (holds the key)"],
            ["dev (profile)", "http://localhost:5173", "Hot-reload Vite dev server"],
        ],
        col_widths=[1.6, 2.4, 2.6],
    )
    add_paragraph(doc, "Common commands:", space_before=4)
    add_code_block(doc,
        "cp .env.example .env          # add OPENAI_API_KEY / ANTHROPIC_API_KEY\n"
        "docker compose up -d --build  # build & run web + api\n"
        "npm run dev                   # local frontend (http://localhost:5173)\n"
        "npm run build                 # production build into dist/\n"
        "npm run typecheck             # TypeScript checking")

    # =====================================================================
    # 15. SECURITY
    # =====================================================================
    add_heading(doc, "15. Security & Privacy", level=1)
    add_bullet(doc, [("Local-first parsing. ", True), ("Metadata is parsed entirely in the browser; nothing is uploaded for parsing.", False)])
    add_bullet(doc, [("Server-held keys. ", True), ("The LLM API key lives only in the proxy's environment; the browser talks to /api, never to the provider directly.", False)])
    add_bullet(doc, [("Minimal AI payload. ", True), ("Only a compact inventory and candidate edges are sent for enrichment, and only when the user explicitly requests it.", False)])
    add_bullet(doc, [("Secrets hygiene. ", True), (".env is git-ignored; .env.example must contain empty placeholders only. Never commit real keys.", False)])
    add_bullet(doc, [("Graceful degradation. ", True), ("With no key configured, the app shows the rules-only graph and disables the AI button.", False)])

    # =====================================================================
    # 16. EXTENSIBILITY
    # =====================================================================
    add_heading(doc, "16. Extensibility & Roadmap", level=1)
    add_bullet(doc, "Stages 2–4, 6–7 are scaffolded: Canonical JSON, Relationship Inference, Classifier, Validator, and BRD generator.")
    add_bullet(doc, "The parser is React-free and can be reused in Node or a Web Worker.")
    add_bullet(doc, "The ontology layer is format-neutral; new RDF serialisations slot in behind the same ParsedOntology contract.")
    add_bullet(doc, "The graph ontology is declarative — adding node/edge types updates the builder, the legend and the inspector from one source of truth.")

    # =====================================================================
    # 17. GLOSSARY
    # =====================================================================
    add_heading(doc, "17. Glossary", level=1)
    add_table(doc,
        headers=["Term", "Definition"],
        rows=[
            ["Metadata bundle", "A Salesforce source-format export (force-app.zip) or folder of metadata files"],
            ["ParsedMetadata", "The typed Stage-1 output contract consumed by later stages"],
            ["Node / Edge", "A typed entity / a typed relationship in the knowledge graph"],
            ["Derivation", "How an edge was produced: explicit, structural, inferred, llm, or hybrid"],
            ["Confidence", "A 0–1 certainty score on each edge"],
            ["Noisy-OR", "Combination 1 − (1 − a)(1 − b) used to blend agreeing signals"],
            ["TBox / ABox", "Ontology schema (classes & properties) / instances (individuals & relations)"],
            ["Blueprint", "An uploaded ontology used to classify metadata and shape its relationships"],
            ["Ontology (graph)", "The declarative schema of node and edge types driving the builder"],
        ],
        col_widths=[1.7, 4.3],
    )

    add_paragraph(doc, "")
    add_paragraph(doc,
        "End of document — Metafore Architecture & Technical Guide, v2.0.",
        italic=True, color=MUTED, align=WD_ALIGN_PARAGRAPH.CENTER, space_before=8)

    out = os.path.join(os.path.dirname(__file__),
                       "Metafore_Architecture_and_Technical_Guide.docx")
    doc.save(out)
    print(f"Saved: {out}")


if __name__ == "__main__":
    build()
