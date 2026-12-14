"""Builds the mockup screens. All content is invented. Run: python build.py

build.py holds the shared parts and the sheet states, flows.py the journeys,
preview.py the single-file preview.html.
"""

import sys
from pathlib import Path

OUT = Path(__file__).parent

ICONS = {
    "harm": '<rect x="4" y="4" width="16" height="16" rx="1"/><path d="M6 18 18 6"/>',
    "harm2": '<rect x="4" y="4" width="16" height="16" rx="1"/><path d="M6 18 18 6M6 6l12 12"/>',
    "own": '<rect x="5" y="5" width="14" height="14" rx="1" fill="currentColor"/>',
    "party": '<circle cx="12" cy="12" r="8" fill="currentColor"/>',
    "gm": '<path d="M12 3 21 12 12 21 3 12Z"/><circle cx="12" cy="12" r="2.5" fill="currentColor"/>',
    "ok": '<path d="m5 13 5 5L20 7"/>',
    "no": '<path d="M6 6l12 12M18 6 6 18"/>',
    "offline": '<path d="M7 18h10a4 4 0 0 0 1-8 6 6 0 0 0-10-3M4 4l16 16"/>',
    "ban": '<circle cx="12" cy="12" r="8"/><path d="M6.5 6.5l11 11"/>',
    "lock": '<rect x="5" y="11" width="14" height="9" rx="1"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    "paper": '<path d="M6 3h9l3 3v15H6Z"/><path d="M15 3v3h3"/>',
    "shield": '<path d="M12 3 20 6v6c0 5-4 8-8 9-4-1-8-4-8-9V6Z"/>',
    "down": '<path d="M12 4v13M6 12l6 6 6-6"/>',
    "note": '<path d="M5 4h14v12l-4 4H5Z"/><path d="M15 20v-4h4"/>',
    "sheet": '<path d="M6 3h12v18H6Z"/><path d="M9 8h6M9 12h6M9 16h3"/>',
    "people": '<circle cx="9" cy="9" r="3.5"/><path d="M3 20c0-4 3-6 6-6s6 2 6 6M16 6a3 3 0 0 1 0 6M18 14c2 1 3 3 3 6"/>',
    "book": '<path d="M12 6c-2-2-5-2-8-1v14c3-1 6-1 8 1 2-2 5-2 8-1V5c-3-1-6-1-8 1Zm0 0v14"/>',
    "log": '<path d="M5 4h14v16H5Z"/><path d="M9 4v16M12 9h4M12 13h4"/>',
    "plus": '<path d="M12 5v14M5 12h14"/>',
    "minus": '<path d="M5 12h14"/>',
    "back": '<path d="M15 5l-7 7 7 7"/>',
    "clock": '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>',
    "dot": '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3" fill="currentColor"/>',
    "go": '<path d="M9 5l7 7-7 7"/>',
    "search": '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
    "menu": '<path d="M4 7h16M4 12h16M4 17h16"/>',
    "table": '<path d="M3 8h18M6 8v11M18 8v11M9 4h6"/>',
    "pause": '<path d="M9 6v12M15 6v12"/>',
    "home": '<path d="M4 11 12 4l8 7v9H4Z"/><path d="M10 20v-6h4v6"/>',
    "undo": '<path d="M9 7 4 12l5 5"/><path d="M4 12h10a6 6 0 0 1 6 6"/>',
}


def icon(name, size=20):
    return f'<svg class="i" style="width:{size / 17:.2f}rem;height:{size / 17:.2f}rem" viewBox="0 0 24 24" aria-hidden="true">{ICONS[name]}</svg>'


PAGES = {}


def page(name, title, body, theme="dark", wide=False):
    cls = "phone gm-screen" if wide else "phone"
    PAGES[name] = (title, body, theme, cls)
    html = f"""<!doctype html>
<html lang="en" data-theme="{theme}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title}</title>
<link rel="stylesheet" href="direction.css">
</head>
<body class="{cls}">
{body}
<script src="mock.js"></script>
</body>
</html>
"""
    (OUT / f"{name}.html").write_text(html, encoding="utf-8")


def btn(inner, cls="btn line", extra=""):
    return f'<button type="button" class="{cls}" {extra}>{inner}</button>'


def sr(text):
    return f'<span class="sr">{text}</span>'


def boxes(role, filled, total, mark="", threshold=0):
    cells = "".join(
        f'<span class="box{" on" if i < filled else ""}{" limit" if threshold and i == threshold - 1 else ""}"></span>'
        for i in range(total)
    )
    return f'<span class="boxes {role} {mark}" aria-hidden="true">{cells}</span>'


def step(label, role, at_min=False, at_max=False):
    off = lambda flag: "disabled" if flag else ""
    if role == "harm":
        return (
            btn(icon("minus") + "Heal" + sr(f" {label} by one"), "step-btn", off(at_min))
            + btn(icon("plus") + "Hurt" + sr(f": {label} by one"), "step-btn", off(at_max))
        )
    return (
        btn(icon("minus") + sr(f"{label}: one less"), "step-btn square", off(at_min))
        + btn(icon("plus") + sr(f"{label}: one more"), "step-btn square", off(at_max))
    )


def slug(label):
    return label.lower().replace(" ", "-")


def pool(role, label, value, maximum, word, mark="", scope="", threshold=0, changed=False, note="", compact=False, locked=False):
    scope_html = f' <span class="scope">{scope}</span>' if scope else ""
    glyph = "harm2" if mark == "cross" else role
    note_html = f'<p class="pool-note">{note}</p>' if note else ""
    parts = (
        f'<button type="button" class="track"{" disabled" if locked else ""}>{boxes(role, value, maximum, mark, threshold)}{sr(f"Set {label}, now {value} of {maximum}")}</button>',
        f'<div class="step">{step(label, role, locked or value <= 0, locked or value >= maximum)}</div>',
    )
    return f"""<li class="pool {role}{' changed' if changed else ''}{' locked' if locked else ''}">
  <div class="pool-info">
    <h2 class="pool-name"><a href="rule-{slug(label)}.html">{icon(glyph)}{label}{scope_html}{icon("go", 14)}</a></h2>
    <p class="pool-value"><span class="figure"><span class="num">{value}</span><span class="max">/{maximum}</span></span> <span class="word">{word}</span></p>
  </div>
  {"".join(parts if compact else reversed(parts))}
  {note_html}
</li>"""


def pools(vigour=2, daze=1, changed=False, offline=False):
    return f"""<ul class="pools">
{pool("harm", "Vigour", vigour, 8, "lost", changed=changed)}
{pool("harm", "Daze", daze, 6, "taken, spent above 4", mark="cross", threshold=4)}
{pool("own", "Spark", 1, 2, "held")}
{pool("party", "Resolve dice", 3, 5, "held, needs a connection" if offline else "held", scope="party", locked=offline)}
</ul>"""


def conditions(locked=False):
    return f"""<section class="conditions" aria-labelledby="cond">
  <h2 id="cond">Conditions</h2>
  <div class="chips"><a class="chip" href="rule-shaken.html">Shaken &minus;1 Nerve{icon("go", 16)}</a>{btn(icon("plus", 18) + "Add", "chip add", "disabled") if locked else '<a class="chip add" href="add-condition.html">' + icon("plus", 18) + 'Add</a>'}</div>
</section>"""


def menu(role="player"):
    leave = "Leave this table" if role == "gm" else "Leave"
    prefix = "gm-" if role == "gm" else ""
    items = [("Settings", "settings", "dot"), (leave, prefix + "leave", "undo"),
             ("Pause or end session", prefix + "session", "pause"), ("Start page", "start", "home")]
    if role == "out":
        items = [("Start page", "start", "home")]
    if role == "admin":
        items = [("Start page", "start", "home"), ("Sign out of admin", "start", "lock")]
    links = "".join(f'<li><a href="{href}.html">{icon(ic, 20)}{label}</a></li>' for label, href, ic in items)
    links += f'<li class="mock"><a href="index.html">{icon("paper", 20)}Mockup index</a></li>'
    return (f'<details class="menu"><summary class="head-btn">{icon("menu", 22)}<span>Menu</span></summary>'
            f'<ul class="menu-list">{links}</ul></details>')


def top(title, sub="", back="", role="player", find_in="", search=True, status=""):
    states = {
        "": "",
        "synced": f'<span class="status ok">{icon("ok", 16)}Synced</span>',
        "offline": f'<span class="status plain">{icon("offline", 16)}Offline</span>',
        "unsent": f'<span class="status ink">{icon("no", 16)}Unsent</span>',
    }
    back_html = f'<a class="iconlink" href="{back}.html" data-back>{icon("back", 24)}{sr("Back")}</a>' if back else ""
    find = ""
    if search:
        target = find_in or ("gm-rules" if role == "gm" else "rules")
        find = f'<a class="head-btn" href="{target}.html">{icon("search", 22)}<span>Search</span></a>'
    sub_html = f'<p class="sub">{sub} {states[status]}</p>' if sub or status else ""
    return f'<header>{back_html}<div><h1>{title}</h1>{sub_html}</div>{find}{menu(role)}</header>'


def header(title, sub, status="synced"):
    return top(title, sub, status=status)


def nav(current, role="player"):
    first = ("Table", "table", "gm") if role == "gm" else ("Sheet", "sheet", "play")
    prefix = "gm-" if role == "gm" else ""
    items = (first, ("Rules", "book", prefix + "rules"), ("Party", "people", prefix + "party"),
             ("Journal", "log", prefix + "journal"))
    links = ""
    for label, ic, href in items:
        here = ' aria-current="page"' if label == current else ""
        links += f'<a href="{href}.html"{here}>{icon(ic, 22)}<span>{label}</span></a>'
    return f'<nav class="bottom" aria-label="Sections">{links}</nav>'


def screen(head, main, dock="", current=None, over="", announce="", role="player"):
    dock_html = f'<div class="dock">{dock}</div>' if dock else ""
    if over:
        dock_html = f'<div class="dockwrap covered">{dock_html}<div class="over">{over}</div></div>'
    foot = f'<div class="foot">{dock_html}{nav(current, role) if current else ""}</div>'
    live = f'<p class="sr" role="status">{announce}</p>'
    if announce:
        live += '<a class="skip" href="#panel">Go to the new message</a>'
    return f'<div class="screen">{live}{head}<main>{main}</main>{foot}</div>'


def sheet_dock(action, other=("Skills and gear", "character")):
    return f'<div class="dock-pair"><a class="btn line" href="{other[1]}.html">{other[0]}</a>{action}</div>'


def sheet_screen(line="", status="synced", vigour=2, changed=False, over="", announce=""):
    offline = status == "offline"
    main = f"<div class='grow'></div>{pools(vigour, changed=changed, offline=offline)}{conditions(locked=offline)}"
    action = ('<p class="dock-note">Declaring needs a connection.</p>' if offline
              else '<a class="btn primary" href="declare.html">Declare test</a>')
    dock = f'<div class="slot">{line}</div>{sheet_dock(action)}'
    return screen(header("Wren Aldous", "Lamp Warden", status), main, dock, "Sheet", over, announce)


def strip(icon_name, cls, text, action="Undo", extra=""):
    glyph = "undo" if action == "Undo" else "go"
    act = btn(icon(glyph, 18) + action, "link") if action else ""
    return f'<div class="strip"><p class="{cls}" role="status">{icon(icon_name, 18)}<span>{text}</span></p>{act}{btn(extra, "link") if extra else ""}</div>'


page("play", "Sheet", sheet_screen())
page("play-light", "Sheet by day", sheet_screen(), theme="light")
page("changed", "Sheet after a change", sheet_screen(strip("ok", "ok", "Vigour now 3 of 8 lost"), vigour=3, changed=True))
page("offline", "Offline", sheet_screen(strip("offline", "plain", "Offline. 2 changes waiting. No reminders.", ""), "offline"))
page("resynced", "Changes sent", sheet_screen(strip("ok", "ok", "Connected again. 2 changes sent.", "")))
page("send-failed", "A change was not sent", sheet_screen(strip("no", "ink", "Spark &minus;1 not sent.", "Retry", "Discard"), "unsent"))
page("later", "A reminder is waiting", sheet_screen(strip("note", "plain", "1 reminder waiting.", "Open")))

REMINDER = f"""<section class="note" id="panel" aria-labelledby="rem">
  <div class="note-head">{icon("note")}<h2 id="rem">Lamplight Vow</h2><span class="count">1 of 2</span>{btn("Later", "link")}</div>
  <p><b>+2 dice</b> for Osk&rsquo;s saving throw if Osk is within 10 m of you.</p>
  <div class="answers">{btn("In range", "btn solid")}{btn("Not in range", "btn line")}</div>
</section>"""
page("reminder", "Sheet with a reminder", sheet_screen(over=REMINDER, announce="Reminder: Lamplight Vow"))
page("answered", "Reminder answered", sheet_screen(strip("ok", "ok", "In range. Osk gets +2 dice.")))

RESULT = f"""<div class="result" id="panel">
  <p class="ok">{icon("ok", 18)}Saving throw declared</p>
  <p class="sub">Nerve. Shaken &minus;1 applies to you.</p>
  <div class="answers">{btn(icon("ok") + "Passed")}{btn(icon("no") + "Failed")}</div>
  <div class="answers">{btn(icon("undo", 18) + "Undo declaration", "link")}{btn("Skip result", "link")}</div>
</div>"""
page("declared", "Test declared", sheet_screen(over=RESULT, announce="Saving throw declared"))


def choice(name, hint):
    return f'<li><button type="button" class="choice"><span class="choice-main">{name}<span class="choice-hint">{hint}</span></span>{icon("go", 18)}</button></li>'


def declare_screen(who, extra, tests):
    radios = ""
    for option in ("Me", "Someone else", "Whole table"):
        checked = " checked" if option == who else ""
        radios += f'<label><input type="radio" name="who"{checked}><span>{option}</span></label>'
    head = top("Declare a test", "Tap a test. You roll your own dice.", back="play")
    main = f"""<div class="grow"></div>
  <fieldset class="segmented"><legend>Who is testing?</legend>{radios}</fieldset>{extra}
  <ul class="choices">{tests}</ul>"""
    return screen(head, main, '<a class="btn line full" href="play.html">Cancel</a>')


page("declare", "Declare a test", declare_screen("Me", "",
     choice("Saving throw", "Nerve, Shaken &minus;1") + choice("Attack", "Might or Nimbleness")
     + choice("Dread test", "Nerve, Shaken &minus;1") + choice("Skill test", "Choose a skill next")))
page("declare-other", "Declare for someone else", declare_screen("Someone else",
     '<label class="field">Character<select><option>Osk Ferrow</option><option>Bryn Cotter</option></select></label>',
     choice("Saving throw", "Nerve") + choice("Attack", "Might or Nimbleness") + choice("Skill test", "Choose a skill next")))


def declare_step(title, sub, tests, extra=""):
    head = top(title, sub, back="declare")
    return screen(head, f'<div class="grow"></div>{extra}<ul class="choices">{tests}</ul>', '<a class="btn line full" href="play.html">Cancel</a>')


page("declare-skill", "Choose a skill", declare_step("Skill test", "Choose a skill.",
     choice("Climb", "Might") + choice("Listen", "Wits") + choice("Persuade", "Nerve, Shaken &minus;1"),
     '<label class="field">Find a skill<input type="search"></label>'))
page("declare-attack", "Choose an attack", declare_step("Attack", "Choose how you attack.",
     choice("Billhook", "Might") + choice("Hand crossbow", "Nimbleness")))
page("declare-table", "Declare for the whole table", declare_screen("Whole table", '<p class="sub">Everyone at the table gets this test.</p>',
     choice("Saving throw", "Each their own") + choice("Dread test", "Each their own") + choice("Skill test", "Choose a skill next")))


page("states", "Sheet edge states", screen(header("Wren Aldous-Carrow of the Seventh Stair", "Lamp Warden"), f"""<div class="grow"></div>
<ul class="pools">
{pool("harm", "Vigour", 14, 14, "lost", note=icon("down", 16) + "Full. Hurt is at its limit.")}
{pool("harm", "Daze", 5, 6, "taken", mark="cross", threshold=4, note=icon("down", 16) + "Spent. Above 4.")}
{pool("own", "Spark", 0, 2, "held")}
</ul>
<section class="conditions"><h2>Conditions</h2><p class="sub">None.</p><div class="chips">{btn(icon("plus", 18) + "Add", "chip add")}</div></section>""", "<a class=\"btn primary\" href=\"declare.html\">Declare test</a>", "Sheet"))


import flows
import preview

flows.build(sys.modules[__name__])

FACES = "".join(
    f'@font-face{{font-family:{family};src:url(fonts/{stem}-latin-{weight}-normal.woff2) format("woff2");font-weight:{weight};font-display:swap}}\n'
    for family, stem, weights in (("Alegreya", "alegreya", (400, 700)), ('"Alegreya Sans"', "alegreya-sans", (400, 500, 700)))
    for weight in weights
)
(OUT / "direction.css").write_text(FACES + (OUT / "base.css").read_text(encoding="utf-8"), encoding="utf-8")
preview.write(OUT, PAGES)
print("built", len(PAGES), "screens and preview.html")
