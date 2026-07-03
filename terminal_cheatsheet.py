from reportlab.lib.pagesizes import letter
from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import inch
from reportlab.platypus import SimpleDocTemplate, Table, TableStyle, Paragraph, Spacer
from reportlab.lib.enums import TA_CENTER, TA_LEFT

OUTPUT = "/Users/noahyan/Claude/terminal_cheatsheet.pdf"

doc = SimpleDocTemplate(
    OUTPUT,
    pagesize=letter,
    rightMargin=0.6*inch,
    leftMargin=0.6*inch,
    topMargin=0.6*inch,
    bottomMargin=0.6*inch,
)

PURPLE   = colors.HexColor("#7C3AED")
BLUE     = colors.HexColor("#2563EB")
GREEN    = colors.HexColor("#16A34A")
ORANGE   = colors.HexColor("#EA580C")
PINK     = colors.HexColor("#DB2777")
BG_LIGHT = colors.HexColor("#F5F3FF")
ROW_ALT  = colors.HexColor("#EDE9FE")
WHITE    = colors.white
DARK     = colors.HexColor("#1E1B4B")
GRAY     = colors.HexColor("#6B7280")

styles = getSampleStyleSheet()

title_style = ParagraphStyle(
    "Title", fontSize=26, textColor=PURPLE, alignment=TA_CENTER,
    fontName="Helvetica-Bold", spaceAfter=4,
)
subtitle_style = ParagraphStyle(
    "Subtitle", fontSize=12, textColor=GRAY, alignment=TA_CENTER,
    fontName="Helvetica", spaceAfter=14,
)
section_style = ParagraphStyle(
    "Section", fontSize=13, textColor=WHITE, alignment=TA_LEFT,
    fontName="Helvetica-Bold",
)
cmd_style = ParagraphStyle(
    "Cmd", fontSize=10, textColor=BLUE, fontName="Courier-Bold",
    leftIndent=4,
)
desc_style = ParagraphStyle(
    "Desc", fontSize=10, textColor=DARK, fontName="Helvetica",
    leftIndent=4,
)
example_style = ParagraphStyle(
    "Example", fontSize=9, textColor=GREEN, fontName="Courier",
    leftIndent=4,
)
tip_style = ParagraphStyle(
    "Tip", fontSize=10, textColor=DARK, fontName="Helvetica",
    leftIndent=6,
)

sections = [
    {
        "title": "📁  Moving Around",
        "color": PURPLE,
        "rows": [
            ("pwd",       "Print Working Directory — shows where you are right now",         "pwd"),
            ("ls",        "List — shows all files and folders here",                         "ls"),
            ("ls -la",    "List (detailed) — shows hidden files + sizes too",                "ls -la"),
            ("cd folder", "Change Directory — move into a folder",                           "cd Documents"),
            ("cd ..",     "Go back one folder (up a level)",                                 "cd .."),
            ("cd ~",      "Go straight to your home folder, no matter where you are",        "cd ~"),
        ],
    },
    {
        "title": "📄  Files & Folders",
        "color": BLUE,
        "rows": [
            ("mkdir name",       "Make Directory — create a new folder",                     "mkdir MyProject"),
            ("touch file",       "Create a brand-new empty file",                            "touch notes.txt"),
            ("cp file dest",     "Copy — copies a file to a new location",                   "cp notes.txt backup.txt"),
            ("mv file dest",     "Move (or rename) a file",                                  "mv old.txt new.txt"),
            ("rm file",          "Remove — deletes a file (careful — no trash!)",            "rm junk.txt"),
            ("rm -r folder",     "Remove a whole folder and everything inside it",           "rm -r OldStuff"),
            ("cat file",         "Show the contents of a file right in the terminal",        "cat notes.txt"),
        ],
    },
    {
        "title": "🔍  Finding Things",
        "color": GREEN,
        "rows": [
            ("find . -name",     "Search for a file by name starting here",                 'find . -name "*.txt"'),
            ("grep word file",   "Search inside a file for a word or phrase",               "grep hello notes.txt"),
            ("history",          "Show all the commands you've typed before",               "history"),
            ("clear",            "Clear — wipes the screen so it looks tidy",              "clear"),
        ],
    },
    {
        "title": "💡  Super Useful Tips",
        "color": ORANGE,
        "rows": [
            ("Tab key",          "Auto-complete a file or command name — saves typing!",    "type 'Doc' then Tab"),
            ("↑ / ↓ arrows",     "Scroll through your command history",                    "press ↑ to repeat last cmd"),
            ("Ctrl + C",         "Stop a running program immediately",                     "Ctrl + C"),
            ("Ctrl + L",         "Clear the screen (same as 'clear')",                    "Ctrl + L"),
            ("man command",      "Manual — shows help for any command",                   "man ls"),
        ],
    },
    {
        "title": "🌐  Network & Info",
        "color": PINK,
        "rows": [
            ("ping site",        "Check if a website is reachable",                       "ping google.com"),
            ("whoami",           "Shows your username",                                   "whoami"),
            ("date",             "Shows today's date and time",                           "date"),
            ("df -h",            "Disk free — how much storage space you have left",      "df -h"),
            ("echo text",        "Print any text to the screen",                         'echo "Hello World!"'),
        ],
    },
]


def make_section(sec):
    hdr_color = sec["color"]
    elements = []

    # Section header bar
    header_table = Table(
        [[Paragraph(sec["title"], section_style)]],
        colWidths=[7.3*inch],
    )
    header_table.setStyle(TableStyle([
        ("BACKGROUND", (0,0), (-1,-1), hdr_color),
        ("TOPPADDING",    (0,0), (-1,-1), 6),
        ("BOTTOMPADDING", (0,0), (-1,-1), 6),
        ("LEFTPADDING",   (0,0), (-1,-1), 10),
        ("ROUNDEDCORNERS", [6, 6, 0, 0]),
    ]))
    elements.append(header_table)

    # Data rows: Command | What it does | Example
    col_w = [1.55*inch, 3.45*inch, 2.3*inch]
    # Column header row
    col_header = [
        Paragraph("<b>Command</b>", ParagraphStyle("ch", fontSize=9, textColor=WHITE, fontName="Helvetica-Bold")),
        Paragraph("<b>What it does</b>", ParagraphStyle("ch", fontSize=9, textColor=WHITE, fontName="Helvetica-Bold")),
        Paragraph("<b>Example</b>",  ParagraphStyle("ch", fontSize=9, textColor=WHITE, fontName="Helvetica-Bold")),
    ]
    data = [col_header]

    for i, (cmd, desc, ex) in enumerate(sec["rows"]):
        data.append([
            Paragraph(cmd, cmd_style),
            Paragraph(desc, desc_style),
            Paragraph(ex, example_style),
        ])

    tbl = Table(data, colWidths=col_w, repeatRows=1)
    row_count = len(data)
    style_cmds = [
        ("BACKGROUND",    (0,0), (-1,0),  hdr_color),
        ("TEXTCOLOR",     (0,0), (-1,0),  WHITE),
        ("FONTNAME",      (0,0), (-1,0),  "Helvetica-Bold"),
        ("FONTSIZE",      (0,0), (-1,0),  9),
        ("TOPPADDING",    (0,0), (-1,-1), 5),
        ("BOTTOMPADDING", (0,0), (-1,-1), 5),
        ("LEFTPADDING",   (0,0), (-1,-1), 6),
        ("RIGHTPADDING",  (0,0), (-1,-1), 6),
        ("ROWBACKGROUNDS",(0,1), (-1,-1), [WHITE, ROW_ALT]),
        ("GRID",          (0,0), (-1,-1), 0.5, colors.HexColor("#D1D5DB")),
        ("VALIGN",        (0,0), (-1,-1), "MIDDLE"),
    ]
    tbl.setStyle(TableStyle(style_cmds))
    elements.append(tbl)
    elements.append(Spacer(1, 14))
    return elements


story = []

story.append(Paragraph("Terminal Cheat Sheet", title_style))
story.append(Paragraph("A beginner's guide to talking to your computer  🖥️", subtitle_style))

# Intro tip box
intro_data = [[
    Paragraph(
        "🚀  <b>What is the terminal?</b>  It's a way to control your computer by typing commands instead of clicking. "
        "It looks tricky at first, but once you learn a few commands it feels like a superpower!",
        tip_style,
    )
]]
intro_tbl = Table(intro_data, colWidths=[7.3*inch])
intro_tbl.setStyle(TableStyle([
    ("BACKGROUND",    (0,0), (-1,-1), BG_LIGHT),
    ("TOPPADDING",    (0,0), (-1,-1), 8),
    ("BOTTOMPADDING", (0,0), (-1,-1), 8),
    ("LEFTPADDING",   (0,0), (-1,-1), 10),
    ("RIGHTPADDING",  (0,0), (-1,-1), 10),
    ("BOX",           (0,0), (-1,-1), 1.5, PURPLE),
    ("ROUNDEDCORNERS",[6, 6, 6, 6]),
]))
story.append(intro_tbl)
story.append(Spacer(1, 14))

for sec in sections:
    story.extend(make_section(sec))

# Footer
footer_data = [[
    Paragraph(
        "💜  Remember: you can't break your computer just by typing commands — but always double-check before using <font color='#DC2626'><b>rm</b></font>! "
        "  |  Type <font color='#2563EB'><b>man &lt;command&gt;</b></font> for help on any command.",
        ParagraphStyle("footer", fontSize=9, textColor=DARK, fontName="Helvetica", alignment=TA_CENTER),
    )
]]
footer_tbl = Table(footer_data, colWidths=[7.3*inch])
footer_tbl.setStyle(TableStyle([
    ("BACKGROUND",    (0,0), (-1,-1), BG_LIGHT),
    ("TOPPADDING",    (0,0), (-1,-1), 7),
    ("BOTTOMPADDING", (0,0), (-1,-1), 7),
    ("LEFTPADDING",   (0,0), (-1,-1), 10),
    ("RIGHTPADDING",  (0,0), (-1,-1), 10),
    ("BOX",           (0,0), (-1,-1), 1, PURPLE),
]))
story.append(footer_tbl)

doc.build(story)
print(f"PDF saved to {OUTPUT}")
