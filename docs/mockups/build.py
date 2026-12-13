"""Builds the mockup screens. All content is invented. Run: python build.py"""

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
    "undo": '<path d="M9 7 4 12l5 5"/><path d="M4 12h10a6 6 0 0 1 6 6"/>',
}


def icon(name, size=20):
    return f'<svg class="i" style="width:{size / 17:.2f}rem;height:{size / 17:.2f}rem" viewBox="0 0 24 24" aria-hidden="true">{ICONS[name]}</svg>'


def page(name, title, body, theme="dark", wide=False):
    html = f"""<!doctype html>
<html lang="en" data-theme="{theme}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title}</title>
<link rel="stylesheet" href="direction.css">
</head>
<body class="{'wide' if wide else 'phone'}">
{body}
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
    <h2 class="pool-name"><a href="rule.html">{icon(glyph)}{label}{scope_html}{icon("go", 14)}</a></h2>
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
  <div class="chips">{btn("Shaken &minus;1 Nerve" + icon("go", 16), "chip")}{btn(icon("plus", 18) + "Add", "chip add", "disabled" if locked else "")}</div>
</section>"""


def header(title, sub, status="synced"):
    states = {
        "synced": f'<span class="status ok">{icon("ok", 16)}Synced</span>',
        "offline": f'<span class="status plain">{icon("offline", 16)}Offline</span>',
        "unsent": f'<span class="status ink">{icon("no", 16)}Unsent</span>',
    }
    if title.startswith("Wren"):
        title = f'<a href="settings.html">{title}{sr(", settings")}{icon("go", 16)}</a>'
    return f'<header><div><h1>{title}</h1><p class="sub">{sub}</p></div>{states[status]}</header>'


def nav(current):
    items = (("Sheet", "sheet", "play"), ("Party", "people", "party"), ("Rules", "book", "rules"), ("Journal", "log", "journal"))
    links = ""
    for label, ic, href in items:
        here = ' aria-current="page"' if label == current else ""
        links += f'<a href="{href}.html"{here}>{icon(ic, 22)}<span>{label}</span></a>'
    return f'<nav class="bottom" aria-label="Sections">{links}</nav>'


def screen(head, main, dock="", current=None, over="", announce=""):
    dock_html = f'<div class="dock">{dock}</div>' if dock else ""
    if over:
        dock_html = f'<div class="dockwrap covered">{dock_html}<div class="over">{over}</div></div>'
    foot = f'<div class="foot">{dock_html}{nav(current) if current else ""}</div>'
    live = f'<p class="sr" role="status">{announce}</p>'
    if announce:
        live += '<a class="skip" href="#panel">Go to the new message</a>'
    return f'<div class="screen">{live}{head}<main>{main}</main>{foot}</div>'


def sheet_screen(line="", status="synced", vigour=2, changed=False, over="", announce=""):
    offline = status == "offline"
    main = f"<div class='grow'></div>{pools(vigour, changed=changed, offline=offline)}{conditions(locked=offline)}"
    action = ('<p class="dock-note">Declaring needs a connection.</p>' if offline
              else '<a class="btn primary" href="declare.html">Declare test</a>')
    dock = f'<div class="slot">{line}</div>{action}'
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
    head = f'<header><a class="iconlink" href="play.html">{icon("back", 24)}{sr("Back to sheet")}</a><div><h1>Declare a test</h1><p class="sub">Tap a test. You roll your own dice.</p></div></header>'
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
    head = f'<header><a class="iconlink" href="declare.html">{icon("back", 24)}{sr("Back")}</a><div><h1>{title}</h1><p class="sub">{sub}</p></div></header>'
    return screen(head, f'<div class="grow"></div>{extra}<ul class="choices">{tests}</ul>', '<a class="btn line full" href="play.html">Cancel</a>')


page("declare-skill", "Choose a skill", declare_step("Skill test", "Choose a skill.",
     choice("Climb", "Might") + choice("Listen", "Wits") + choice("Persuade", "Nerve, Shaken &minus;1"),
     '<label class="field">Find a skill<input type="search"></label>'))
page("declare-attack", "Choose an attack", declare_step("Attack", "Choose how you attack.",
     choice("Billhook", "Might") + choice("Hand crossbow", "Nimbleness")))
page("declare-table", "Declare for the whole table", declare_screen("Whole table", '<p class="sub">Everyone at the table gets this test.</p>',
     choice("Saving throw", "Each their own") + choice("Dread test", "Each their own") + choice("Skill test", "Choose a skill next")))


def mate(name, detail, tag_cls, tag_icon, tag):
    return f'<li class="mate"><div><h3>{name}</h3><p class="sub">{detail}</p></div><span class="tag {tag_cls}">{icon(tag_icon, 16)}{tag}</span></li>'


page("party", "Party", screen(header("Party", "4 of 5 use Hireling. Tam is on paper."), f"""
  <ul class="pools">{pool("party", "Resolve dice", 3, 5, "held", scope="party")}</ul>
  <section aria-labelledby="mates"><h2 id="mates">What the others share with you</h2>
  <ul class="rows">
    {mate("Osk Ferrow", "Shares Vigour", "harm", "harm", "3 of 8 lost")}
    {mate("Bryn Cotter", "Shares Vigour and talents", "plain", "shield", "Unhurt")}
    {mate("Ilse Varn", "Stand-in today: Pia. Shares nothing", "plain", "lock", "Private")}
    {mate("Tam Rudd", "Playing on paper", "plain", "paper", "On paper")}
  </ul></section>
  <p class="sub mine">You share Vigour with the party.</p>""", btn("Change what I share", "btn line full"), "Party"))


def link_row(name, hint, lead=""):
    lead_html = icon(lead, 18) if lead else ""
    return f'<li><a class="row" href="rule.html"><span class="row-main">{lead_html}{name}</span><span class="row-hint">{hint}{icon("go", 16)}</span></a></li>'


page("rules", "Rules", screen(header("Rules", "Demo campaign"), f"""
  <label class="field">Search rules<input type="search" value="daz"></label>
  <ul class="rows">{link_row("Daze", "Pool", "harm2")}{link_row("Dazzled", "Condition")}</ul>
  <h2>Looked up this session</h2>
  <ul class="rows">{link_row("Spent", "Condition")}{link_row("Breather", "Recovery")}</ul>""", current="Rules"))

page("rules-empty", "No rule found", screen(header("Rules", "Demo campaign"), """
  <label class="field">Search rules<input type="search" value="grapnel"></label>
  <p class="mine">No rule called &ldquo;grapnel&rdquo;. Your GM or admin can add one.</p>""", current="Rules"))

RULE_HEAD = f'<header><a class="iconlink" href="rules.html">{icon("back", 24)}{sr("Back to search")}</a><div><h1 class="harm titled">{icon("harm2", 24)}Daze</h1><p class="sub">Starter variant</p></div></header>'
RULE_MAIN = f"""
  <p class="prose">A creature takes Daze from strain and shock. A Daze above its Poise leaves it Spent until it takes a Breather.</p>
  <p>{btn(icon("book", 18) + "Rulebook page 12", "btn line small")}</p>
  <h2>Leads to</h2>
  <ul class="rows">{link_row("Spent", "Condition")}{link_row("Breather", "Recovery")}</ul>
  <h2>Off in this campaign</h2>
  <ul class="rows off"><li><p class="row"><span class="row-main"><s>Winded</s></span><span class="row-hint">{icon("ban", 14)}Turned off by the group</span></p></li></ul>"""
page("rule", "Rule entry", screen(RULE_HEAD, RULE_MAIN, current="Rules"))
page("rule-light", "Rule entry by day", screen(RULE_HEAD, RULE_MAIN, current="Rules"), theme="light")


def entry(time, text, meta, tag_cls, tag_icon, tag):
    return f'<li class="entry"><span class="time">{time}</span><div><p>{text}</p><p class="sub">{meta}</p></div><span class="tag {tag_cls}">{icon(tag_icon, 16)}{tag}</span></li>'


page("journal", "Journal", screen(header("Journal", "Session 4, today"), f"""<div class="grow"></div><ul class="rows">
  {entry("19:42", "The toll keeper wants a token, not coin.", "Bryn", "party", "party", "Party")}
  {entry("20:14", "Lamplight Vow applied to a saving throw.", "Logged by Hireling", "plain", "lock", "Only you")}
  {entry("20:31", "Vigour 0 to 2 lost.", "Logged by Hireling", "plain", "lock", "Only you")}
  {entry("20:40", "Ask the ferrywoman about the seventh beacon.", "Your note", "plain", "lock", "Only you")}
</ul>""", '<form class="compose"><fieldset class="segmented two"><legend>Who can see the new note?</legend>'
    '<label><input type="radio" name="vis" checked><span>' + icon("lock", 16) + 'Only you</span></label>'
    '<label><input type="radio" name="vis"><span class="party">' + icon("party", 16) + 'Party</span></label></fieldset>'
    '<div class="add-note"><label class="field">Add a note<input type="text"></label>' + btn("Add") + "</div></form>", "Journal"))

page("states", "Sheet edge states", screen(header("Wren Aldous-Carrow of the Seventh Stair", "Lamp Warden"), f"""<div class="grow"></div>
<ul class="pools">
{pool("harm", "Vigour", 14, 14, "lost", note=icon("down", 16) + "Full. Hurt is at its limit.")}
{pool("harm", "Daze", 5, 6, "taken", mark="cross", threshold=4, note=icon("down", 16) + "Spent. Above 4.")}
{pool("own", "Spark", 0, 2, "held")}
</ul>
<section class="conditions"><h2>Conditions</h2><p class="sub">None.</p><div class="chips">{btn(icon("plus", 18) + "Add", "chip add")}</div></section>""", "<a class=\"btn primary\" href=\"declare.html\">Declare test</a>", "Sheet"))


def npc(name, filled, total, selected=False, down=False, cond="", suggest=False):
    check = " checked" if selected else ""
    state = btn(cond + icon("no", 14) + sr(": remove"), "chip") if cond else ""
    if down:
        state += btn(icon("down", 14) + "Down" + icon("no", 14) + sr(": remove"), "chip")
    elif suggest:
        state += btn(icon("down", 14) + "Mark down?" + sr(f": {name}"), "chip")
    return f"""<li class="npc{' is-down' if down else ''}"><label><input type="checkbox"{check}><span class="name">{name}</span></label>{state}
  {sr(f"{filled} of {total} damage")}<button type="button" class="track">{boxes("harm", filled, total)}{sr(f"Correct damage on {name}")}</button></li>"""


def player(name, cls, ic, text):
    return f'<li class="mate"><span>{name}</span><span class="tag {cls}">{icon(ic, 16)}{text}</span></li>'


AMOUNTS = "".join(
    btn(str(n), "btn line num-btn", f'aria-pressed="{str(n == 2).lower()}" aria-keyshortcuts="{n}"') for n in (1, 2, 3, 4, 5)
)

page("gm", "GM: running a scene", f"""<div class="screen">
<header class="bar"><p class="brand">Hireling</p><p class="sub">Demo campaign, GM seat</p>
<nav aria-label="Sections" class="tabs"><a href="#" aria-current="page">Session</a><a href="#">Scenes</a><a href="#">Assets</a><a href="#">Rules</a></nav>
<span class="status ok">{icon("ok", 16)}Synced</span>{btn(icon("undo") + "Undo: 1 damage on Wight 2")}<span class="gap"></span>{btn("Pause session", "link")}</header>
<main class="gm-grid">
  <section class="panel" aria-labelledby="scene">
    <div class="panel-head"><h1 id="scene">Toll house</h1><span class="tag gm">{icon("gm", 16)}GM only</span></div>
    <h2>Wights, group of 4</h2>
    <ul class="rows">{npc("Wight 1", 3, 3, down=True)}{npc("Wight 2", 1, 3, True)}{npc("Wight 3", 0, 3, True, cond="Shaken")}{npc("Wight 4", 0, 3, True)}</ul>
    <h2>Single</h2>
    <ul class="rows">{npc("Toll keeper", 6, 6, suggest=True)}</ul>
    <div class="hit"><p><b>3 selected.</b> One attack, logged on each.</p>
      <div class="amounts" role="group" aria-label="Damage to each">{AMOUNTS}<label class="field inline">Other<input type="number" inputmode="numeric"></label></div>
      {btn("Log 2 damage on 3", "btn primary", 'aria-keyshortcuts="Enter"')}{btn("Heal 2 on 3")}{btn(icon("plus", 18) + "Condition on 3")}</div>
    <p class="sub keys">While this damage bar has focus: 1 to 5 set the amount, Enter logs it. Ctrl+Z undoes.</p>
  </section>
  <aside>
    <section class="panel" aria-labelledby="shared"><h2 id="shared">Shared pools</h2>
      <ul class="pools compact">{pool("party", "Resolve dice", 3, 5, "held", scope="party", compact=True)}{pool("gm", "Gloom", 2, 6, "held", scope="GM only", compact=True)}</ul></section>
    <section class="panel" aria-labelledby="send"><h2 id="send">Send a test</h2>
      <div class="pair"><label class="field">Test<select><option>Dread test</option></select></label>
      <label class="field">Difficulty<input type="number" value="3" inputmode="numeric"></label></div>
      {btn("Send to all players", "btn line full")}</section>
    <section class="panel" aria-labelledby="table"><h2 id="table">Table</h2>
      <ul class="rows">{player("Wren", "ink", "ok", "Passed")}{player("Osk", "ink", "no", "Failed")}{player("Bryn", "plain", "dot", "Declared")}{player("Ilse", "plain", "clock", "Sent, waiting")}{player("Tam", "plain", "paper", "On paper")}</ul>
      <p class="sub">Latest: Dread test, difficulty 3, sent 20:52.</p></section>
  </aside>
</main>
</div>""", wide=True)

PORTRAIT = '<svg width="48" height="48" viewBox="0 0 24 24" class="i" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c1-5 4-7 8-7s7 2 8 7"/></svg>'


def card(name, facts, intro, state, state_icon, picked=False, portrait=True, free=True):
    picture = f'<span class="portrait" role="img" aria-label="Portrait of {name}">{PORTRAIT}</span>' if portrait else ""
    rows = "".join(f"<span class='fact'><span>{key}</span><span>{value}</span></span>" for key, value in facts)
    intro_html = f'<span class="sub">{intro}</span>' if intro else ""
    key = name.split()[0].lower()
    pick = (f'<input type="radio" name="character" aria-labelledby="{key}-name" aria-describedby="{key}-about"'
            f'{" checked" if picked else ""}>') if free else ""
    mark = f'<span class="tag ink picked">{icon("ok", 16)}Picked</span>' if free else ""
    tag = "label" if free else "div"
    mine = "" if free or state_icon == "paper" else '<a class="link" href="claim-pin.html">This is mine, enter PIN' + sr(f" for {name}") + '</a>'
    return f"""<li><{tag} class="card{'' if free else ' unavailable'}">{pick}{picture}<span class="card-body">
  <b id="{key}-name">{name}</b><span class="about" id="{key}-about">{rows}{intro_html}</span><span class="tag plain">{icon(state_icon, 16)}{state}</span>{mark}</span></{tag}>{mine}</li>"""


page("claim", "Choose your character", screen(
    '<header><div><h1>Who are you playing?</h1><p class="sub">Demo campaign</p></div></header>',
    '<ul class="cards">'
    + card("Wren Aldous", (("Calling", "Lamp Warden"), ("Home", "Saltmarsh"), ("Keywords", "Warden, Lampborn")),
           "Raised among the causeway lamps, you keep the vigil others forgot.", "Free", "dot", picked=True)
    + card("Osk Ferrow", (("Calling", "Guild Runner"), ("Keywords", "Guild")), "Introduction kept private.", "Taken by Mira", "lock", free=False)
    + card("Tam Rudd", (("Calling", "Ferry Hand"),), "", "Playing on paper", "paper", portrait=False, free=False)
    + "</ul>",
    btn("Play Wren Aldous", "btn primary")))

page("claim-pin", "Enter the PIN", screen(
    f'<header><a class="iconlink" href="claim.html">{icon("back", 24)}{sr("Back")}</a><div><h1>Osk Ferrow</h1><p class="sub">Taken by Mira</p></div></header>',
    '<div class="grow"></div><label class="field">PIN<input type="password" inputmode="numeric" autocomplete="current-password"></label>'
    '<p class="sub">Entering it moves this character to this phone. Without a PIN, ask the admin.</p>',
    btn("Take this character", "btn primary")))

page("leave", "Leave this character", screen(
    '<header><div><h1>Leave Wren Aldous?</h1><p class="sub">The character becomes free for others.</p></div></header>',
    '<div class="grow"></div><p>2 changes on this phone are not sent yet. Leaving discards them.</p>',
    btn("Leave and discard", "btn line full") + '<a class="btn line full" href="settings.html">Stay</a>'))


def setting(label, hint, control):
    return f'<label class="setting"><span><b>{label}</b><br><span class="sub">{hint}</span></span>{control}</label>'


page("settings", "Settings", screen(
    f'<header><a class="iconlink" href="play.html">{icon("back", 24)}{sr("Back to sheet")}</a><div><h1>Settings</h1><p class="sub">This phone, Wren Aldous</p></div></header>',
    setting("Keep the screen on", "So reminders are seen. Needs a secure connection.", '<input type="checkbox" checked>')
    + setting("Show my introduction", "Others see it on your character card.", '<input type="checkbox" checked>')
    + '<label class="field">Colours<select><option>Follow this phone</option><option>Tavern night</option><option>Tavern day</option></select></label>'
    + '<label class="field">New PIN, 6 digits or more<input type="password" inputmode="numeric" autocomplete="new-password"></label>'
    + '<label class="field">New PIN again<input type="password" inputmode="numeric" autocomplete="new-password"></label>'
    + btn("Set PIN") + '<p class="sub">No PIN set. The admin can reset a forgotten one.</p>',
    '<a class="btn line full" href="leave.html">Leave this character</a>'))

FACES = "".join(
    f'@font-face{{font-family:{family};src:url(fonts/{stem}-latin-{weight}-normal.woff2) format("woff2");font-weight:{weight};font-display:swap}}\n'
    for family, stem, weights in (("Alegreya", "alegreya", (400, 700)), ('"Alegreya Sans"', "alegreya-sans", (400, 500, 700)))
    for weight in weights
)
(OUT / "direction.css").write_text(FACES + (OUT / "base.css").read_text(encoding="utf-8"), encoding="utf-8")
print("built", len(list(OUT.glob("*.html"))), "screens")
