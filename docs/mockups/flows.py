"""The journeys the owner taps through. All content is invented."""

PORTRAIT = '<svg width="48" height="48" viewBox="0 0 24 24" class="i" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c1-5 4-7 8-7s7 2 8 7"/></svg>'

BOOK = "Lamplight Rulebook (sample)"

# slug: title, kind, part of, book page, text, sections, connected
RULES = {
    "harm-and-recovery": ("Harm and recovery", "Chapter", None, 11,
        ["Harm is counted in two ways. <a href=\"rule-vigour.html\">Vigour</a> marks wounds to the body and <a href=\"rule-daze.html\">Daze</a> marks strain and shock.",
         "Both are recovered between scenes, at different speeds."],
        ["vigour", "daze", "spent", "breather"], []),
    "vigour": ("Vigour", "Pool", "harm-and-recovery", 11,
        ["Each wound marks Vigour as lost. A creature with no Vigour left is down.",
         "Lost Vigour returns only through care or a long rest. A <a href=\"rule-breather.html\">Breather</a> does not restore it."],
        [], ["daze", "breather"]),
    "daze": ("Daze", "Pool", "harm-and-recovery", 12,
        ["A creature takes Daze from strain and shock. A Daze above its Poise leaves it <a href=\"rule-spent.html\">Spent</a> until it takes a <a href=\"rule-breather.html\">Breather</a>."],
        ["daze-above-poise"], ["spent", "breather", "vigour"]),
    "daze-above-poise": ("Daze above Poise", "Section", "daze", 12,
        ["Compare Daze with Poise each time Daze is taken. Equal is still steady. Only more than Poise leaves a creature <a href=\"rule-spent.html\">Spent</a>."],
        [], ["spent"]),
    "spent": ("Spent", "Condition", "harm-and-recovery", 12,
        ["A Spent creature can move and speak, but cannot attack until it takes a <a href=\"rule-breather.html\">Breather</a>."],
        [], ["daze", "breather"]),
    "breather": ("Breather", "Recovery", "harm-and-recovery", 13,
        ["A short rest in a safe place. It clears all <a href=\"rule-daze.html\">Daze</a> and ends <a href=\"rule-spent.html\">Spent</a>."],
        [], ["daze", "spent"]),
    "shaken": ("Shaken", "Condition", "harm-and-recovery", 14,
        ["A Shaken creature takes 1 off every <a href=\"rule-nerve.html\">Nerve</a> test until the source of its fear is gone or a scene ends."],
        [], ["nerve", "breather"]),
    "nerve": ("Nerve", "Attribute", None, 6,
        ["Courage and composure. Used for saving throws, dread tests and <a href=\"rule-persuade.html\">Persuade</a>."],
        [], ["shaken", "persuade"]),
    "climb": ("Climb", "Skill", None, 8,
        ["Test Might to scale walls, ropes and rigging. A short, easy climb needs no test."], [], ["listen"]),
    "listen": ("Listen", "Skill", None, 8,
        ["Test Wits to catch a sound, a step or a voice behind a door."], [], ["climb"]),
    "persuade": ("Persuade", "Skill", None, 9,
        ["Test Nerve to talk someone round. It cannot make anyone act against their own safety."], [], ["nerve", "shaken"]),
    "lamplight-vow": ("Lamplight Vow", "Talent", None, 21,
        ["While you keep a light burning, a companion within 10 m of you adds 2 dice to a saving throw."], [], ["nerve"]),
    "steady-hands": ("Steady Hands", "Talent", None, 22,
        ["You do not take a penalty for working with a tool in the dark or in rain."], [], ["listen"]),
    "billhook": ("Billhook", "Weapon", None, 30,
        ["A long hooked blade. It reaches one step further than a knife. <a href=\"rule-hooking.html\">Hooking</a> applies."],
        [], ["hooking"]),
    "hooking": ("Hooking", "Weapon trait", "billhook", 31,
        ["After a hit, you may pull the target one step closer or off its feet. The GM says whether the ground allows it."], [], ["billhook"]),
    "hand-crossbow": ("Hand crossbow", "Weapon", None, 30,
        ["Fired with one hand. Loading it takes your whole next turn."], [], ["billhook"]),
    "spark": ("Spark", "Pool", None, 17,
        ["Your own luck. Spend 1 to roll a failed die again. It refills when a session starts."], [], ["resolve-dice"]),
    "resolve-dice": ("Resolve dice", "Shared pool", None, 18,
        ["Dice the whole party shares. Anyone may spend one to add a die to a test."], [], ["spark"]),
    "gloom": ("Gloom", "GM pool", None, 40,
        ["The GM spends Gloom to make a scene harder."], [], ["resolve-dice"]),
}


def build(k):
    icon, page, btn, sr, top, nav, screen = k.icon, k.page, k.btn, k.sr, k.top, k.nav, k.screen
    pool, boxes = k.pool, k.boxes

    def go(label, href, cls="btn primary full", lead=""):
        lead_html = icon(lead, 20) if lead else ""
        return f'<a class="{cls}" href="{href}.html">{lead_html}{label}</a>'

    def line(label, href, lead=""):
        return go(label, href, "btn line full", lead)

    def choice(label, hint, href, lead="", extra=""):
        lead_html = icon(lead, 22) if lead else ""
        return (f'<li><a class="choice {extra}" href="{href}.html">{lead_html}<span class="choice-main">{label}'
                f'<span class="choice-hint">{hint}</span></span>{icon("go", 18)}</a></li>')

    def row(label, hint, href, lead=""):
        lead_html = icon(lead, 18) if lead else ""
        return (f'<li><a class="row" href="{href}.html"><span class="row-main">{lead_html}{label}</span>'
                f'<span class="row-hint">{hint}{icon("go", 16)}</span></a></li>')

    def hit(label, meta, text, href, lead=""):
        lead_html = icon(lead, 18) if lead else ""
        return (f'<li><a class="row hit-row" href="{href}.html"><span class="row-main">{lead_html}{label}</span>'
                f'<span class="hit-text">{meta}. {text}</span></a></li>')

    def rows(items):
        return f'<ul class="rows">{items}</ul>'

    def field(label, value="", kind="text", hint=""):
        hint_html = f"<small>{hint}</small>" if hint else ""
        if kind == "area":
            return f'<label class="field">{label}{hint_html}<textarea>{value}</textarea></label>'
        return f'<label class="field">{label}{hint_html}<input type="{kind}" value="{value}"></label>'

    def select(label, *options):
        opts = "".join(f"<option>{option}</option>" for option in options)
        return f'<label class="field">{label}<select>{opts}</select></label>'

    def segmented(legend, name, options, on=0, extra=""):
        labels = "".join(
            f'<label><input type="radio" name="{name}"{" checked" if i == on else ""}><span>{option}</span></label>'
            for i, option in enumerate(options))
        return f'<fieldset class="segmented {extra}"><legend>{legend}</legend>{labels}</fieldset>'

    def check(label, hint, on=True):
        return (f'<label class="check"><input type="checkbox"{" checked" if on else ""}>'
                f'<span><b>{label}</b><span class="sub">{hint}</span></span></label>')

    def flag(cls, ic, text):
        return f'<span class="flag {cls}">{icon(ic, 16)}{text}</span>'

    def panel(title, body):
        return f'<section class="card-panel"><h2>{title}</h2>{body}</section>'

    # ---------------------------------------------------------------- start and join
    page("start", "Start", screen(
        top("Hireling", "Your table companion", role="out"),
        '<ul class="choices lead">'
        + choice("Continue", "Wren Aldous in Causeway Nights", "play", "sheet", "next")
        + choice("Join a table", "Someone gave you a room code or QR", "join", "people")
        + choice("Start a campaign", "New game, alone or with others. Needs an invite code", "new-campaign", "plus")
        + choice("Admin", "Whoever runs this server: rulebook and invite codes", "admin", "lock")
        + "</ul>"
        '<p class="sub gap-top">First time on a new server? Choose Admin. It lists what to do in order.</p>'
        '<p class="gap-top"><a class="link" href="start-empty.html">Mockup: see a brand new server</a></p>'))

    page("start-empty", "Start, new server", screen(
        top("Hireling", "Nothing is set up yet", role="out", search=False),
        '<p class="lead">No rulebook and no campaign yet. The person who runs this server does the setup once.</p>'
        '<ul class="choices lead">'
        + choice("Set up this server", "Admin: upload a rulebook, then start playing", "admin-first", "lock", "next")
        + choice("Join a table", "Works once a campaign exists", "join", "people")
        + "</ul>"))

    page("join", "Join a table", screen(
        top("Join a table", "Ask whoever started the campaign", back="start", role="out"),
        field("Room code", "LANTERN-42", hint="6 to 10 letters and numbers. A QR code fills this in.")
        + field("Your name at the table", "Mira"),
        go("Join", "claim")))

    def card(name, facts, state, state_icon, href=""):
        body = (f'<span class="portrait" aria-hidden="true">{PORTRAIT}</span><span class="card-body"><b>{name}</b>'
                + "".join(f"<span class='fact'><span>{key}</span><span>{value}</span></span>" for key, value in facts)
                + f'<span class="tag plain">{icon(state_icon, 16)}{state}</span></span>')
        if href:
            return f'<li><a class="card ink" href="{href}.html">{body}</a></li>'
        return f'<li><div class="card unavailable">{body}</div><a class="link" href="claim-pin.html">This is mine, enter PIN</a></li>'

    page("claim", "Choose your character", screen(
        top("Who are you playing?", "Causeway Nights", back="start"),
        '<ul class="cards">'
        + card("Wren Aldous", (("Calling", "Lamp Warden"), ("Home", "Saltmarsh")), "Free, tap to play", "dot", "play")
        + card("Osk Ferrow", (("Calling", "Guild Runner"),), "Taken by Mira", "lock")
        + "</ul>",
        go("Create a new character", "create", "btn primary full", "plus") + line("Run the game as GM", "gm", "gm")))

    page("claim-pin", "Enter the PIN", screen(
        top("Osk Ferrow", "Taken by Mira", back="claim"),
        '<div class="grow"></div>' + field("PIN", "", "password")
        + '<p class="sub">Entering it moves this character to this phone. Without a PIN, ask the admin.</p>',
        go("Take this character", "play")))

    page("new-campaign", "Start a campaign", screen(
        top("Start a campaign", "About one minute", back="start", role="out"),
        field("Invite code", "HL-7K2M-9QXD", hint="From whoever runs this server. Not needed while you are signed in as admin.")
        + field("Campaign name", "Causeway Nights")
        + select("Rulebook", BOOK)
        + segmented("How will you play?", "how", ("Alone", "Group, no GM", "Group with GM"), 0)
        + '<p class="sub">Alone or without a GM: you get the sheet, the rules and the journal. A GM adds scenes, enemies and hidden notes. You can add one later.</p>',
        go("Start the campaign", "campaign-ready")))

    page("campaign-ready", "Campaign started", screen(
        top("Causeway Nights", "Campaign started"),
        panel("Next: your character",
              '<p class="sub">Build one step by step, or pick a ready-made one.</p><div class="stack">'
              + go("Create a character", "create") + line("Pick a ready-made character", "claim")
              + line("I am the GM, open the table", "gm", "gm") + "</div>")
        + panel("Later: bring others in",
                '<p class="sub">They choose Join a table and type this room code.</p><p class="code">LANTERN-42</p>'
                '<div class="stack">' + line("Show the QR code", "room-code") + "</div>")))

    page("room-code", "Room code", screen(
        top("Join this table", "Causeway Nights", back="campaign-ready"),
        '<p class="code">LANTERN-42</p><p class="code" role="img" aria-label="QR code placeholder">QR code</p>'
        '<ol class="howto gap-top"><li>Open the same address as this phone.</li><li>Tap Join a table.</li><li>Type the room code, or point the camera at the QR code.</li></ol>',
        line("Done", "campaign-ready")))

    # ---------------------------------------------------------------- admin
    def todo(number, title, text, state, action=""):
        mark = icon("ok", 18) if state == "is-done" else str(number)
        label = {"is-done": "Done. ", "is-next": "Do this next. ", "": ""}[state]
        return f'<li class="{state}"><span class="mark" aria-hidden="true">{mark}</span><div><h2>{title}</h2><p class="sub">{sr(label)}{text}</p>{action}</div></li>'

    def admin_top(sub, search=True):
        return top("Admin", sub, role="admin", search=search)

    page("admin-first", "Admin home, new server", screen(
        admin_top("This server, not a campaign", search=False),
        '<ol class="todo">'
        + todo(1, "Rulebook", "Upload the PDF you own. It stays on this server.", "is-next", go("Upload a rulebook", "admin-upload"))
        + todo(2, "Campaign", "Start one yourself, or give someone an invite code.", "")
        + todo(3, "Characters", "Players create them, or import filled-in sheets.", "")
        + todo(4, "Play", "Share the room code.", "")
        + "</ol>"
        '<p class="lead"><b>A GM is optional.</b> One person alone can play with a sheet, the rules and a journal.</p>'))

    page("admin", "Admin home", screen(
        admin_top("This server, not a campaign"),
        '<ol class="todo">'
        + todo(1, "Rulebook", f"{BOOK}, checked and saved.", "is-done",
               '<a class="link" href="review.html">Open the review again</a><a class="link" href="admin-upload.html">Add another</a>')
        + todo(2, "Campaign", "None yet. Start one, or hand out an invite code.", "is-next",
               go("Start a campaign", "new-campaign") + line("Make an invite code", "invite"))
        + todo(3, "Characters", "Players create their own. You can import filled-in sheets.", "",
               '<a class="link" href="admin-import.html">Import sheets</a>')
        + todo(4, "Play", "Players join with the room code of the campaign.", "")
        + "</ol>"
        '<p class="lead"><b>A GM is optional.</b> One person alone can play with a sheet, the rules and a journal.</p>'
        "<h2>Campaigns</h2>"
        + rows(row("Causeway Nights", "4 players, GM", "admin-campaign"))))

    page("admin-campaign", "Campaign, admin", screen(
        top("Causeway Nights", "Admin view of one campaign", back="admin", role="admin"),
        rows(row("Room code", "LANTERN-42", "room-code") + row("Invite a new campaign", "Invite code", "invite")
             + row("Reset a player PIN", "Forgotten PIN", "admin-pin") + row("Delete this campaign", "Asks for its name", "admin-delete"))))

    page("admin-pin", "Reset a PIN", screen(
        top("Reset a PIN", "Causeway Nights", back="admin-campaign", role="admin"),
        select("Whose PIN?", "Osk Ferrow (Mira)", "Wren Aldous") + '<p class="sub">The character has no PIN afterwards. The player can set a new one in Settings.</p>',
        go("Reset the PIN", "admin-campaign")))

    page("admin-delete", "Delete a campaign", screen(
        top("Delete campaign?", "Causeway Nights", back="admin-campaign", role="admin"),
        '<p class="lead">4 characters, 4 sessions and all notes are removed. The rulebook stays.</p>' + field("Type the campaign name to confirm"),
        line("Delete Causeway Nights", "admin") + go("Keep it", "admin-campaign")))

    page("admin-import", "Import character sheets", screen(
        top("Import sheets", "Filled-in character PDFs", back="admin", role="admin"),
        '<label class="field">Sheet PDF<input type="file"></label><p class="sub">You check each one before it is saved. Players can also create characters themselves.</p>',
        go("Read the sheet", "admin")))

    page("admin-upload", "Upload a rulebook", screen(
        top("Add a rulebook", "Step 1 of the checklist", back="admin", role="admin"),
        '<label class="field">Rulebook PDF<input type="file"></label>' + select("Game system profile", "Sample profile")
        + panel("Reading the book", f'<p class="sub">{flag("ok", "ok", "Pages read")}</p><p class="sub">{flag("ok", "ok", "Sections found: 9")}</p><p class="sub">{flag("ok", "ok", "Done, 3 minutes")}</p>')
        + '<p class="sub gap-top">Next you check what was read. Nothing is used before you finish.</p>',
        go("Check what was read", "review")))

    page("invite", "Invite code", screen(
        top("Invite code", "For one person, one campaign", back="admin", role="admin"),
        '<p class="code">HL-7K2M-9QXD</p><p class="sub">Works once. Runs out on 21 December.</p>'
        '<h2>Send this with it</h2>'
        '<ol class="howto"><li>Open <b>http://hireling.local:8080</b> on your phone.</li><li>Tap <b>Start a campaign</b>.</li><li>Enter the code <b>HL-7K2M-9QXD</b> and a campaign name.</li><li>Create your character. Friends join with the room code the app shows you.</li></ol>'
        '<p class="sub">An invite code starts a new campaign. To join a campaign that exists, people need its room code.</p>',
        btn(icon("paper") + "Copy code and steps", "btn primary") + line("Done", "admin")))

    # ---------------------------------------------------------------- import review
    def review_top(title, sub, back):
        return top(title, sub, back=back, role="admin", find_in="review")

    review_search = ('<label class="field searchbox">Search what was read<input type="search" data-filter></label>'
        '<ul class="rows" data-results hidden>'
        + hit("Daze", "Pool, page 12", "A creature takes Daze from strain and shock.", "review-entry")
        + hit("Spent", "Condition, page 12", "Cannot attack until it takes a Breather.", "review-entry")
        + hit("Climb", "Skill, page 8", "Test Might to scale walls.", "review-entry")
        + hit("Billhook", "Weapon, page 30", "A long hooked blade.", "review-entry")
        + '</ul><p class="lead" data-none hidden>Nothing read under that name. Add it by hand after finishing.</p>')

    page("review", "Check the rulebook", screen(
        review_top("Check what was read", BOOK, "admin"),
        review_search
        + '<div data-idle><p class="lead"><b>41 of 48 accepted.</b> 7 need your eyes: they are marked "To check".</p>'
        + "<h2>Sections of the book</h2>"
        + rows(row("How tests work", flag("ok", "ok", "All accepted"), "review-section")
               + row("Harm and recovery", flag("ink", "dot", "3 to check"), "review-section")
               + row("Skills and talents", flag("ink", "dot", "4 to check"), "review-section")
               + row("Gear", flag("ok", "ok", "All accepted"), "review-section")
               + row("For the GM", flag("gm", "gm", "GM only"), "review-gm"))
        + "</div>",
        go("Finish", "review-finish")))

    page("review-gm", "GM-only chapter", screen(
        review_top("For the GM", "GM only", "review"),
        f'<p class="lead">{flag("gm", "gm", "GM only")}. Opening this shows things players are not meant to read. You can accept it without opening it.</p>',
        go("Accept without opening", "review") + line("Open it anyway", "review-section")))

    def state_row(label, kind, state, href="review-entry"):
        tags = {"ok": flag("ok", "ok", "Accepted"), "check": flag("ink", "dot", "To check")}
        return row(f"{label}", f"{kind}<br>{tags[state]}", href)

    page("review-section", "Section", screen(
        review_top("Harm and recovery", "Pages 11 to 14", "review"),
        '<p class="prose">Harm is counted in two ways. <a href="review-entry.html">Vigour</a> marks wounds to the body and <a href="review-entry.html">Daze</a> marks strain and shock.</p>'
        "<h2>Sub-sections</h2>"
        + rows(state_row("Vigour", "Pool", "check") + state_row("Daze", "Pool", "check") + state_row("Spent", "Condition", "ok")
               + state_row("Breather", "Recovery", "ok") + state_row("Shaken", "Condition", "check")),
        go("Accept all 3 to check here", "review") + line("Open page 11", "review-page", "book")))

    page("review-entry", "Entry to check", screen(
        review_top("Daze", "To check, page 12", "review-section"),
        '<p class="crumb"><span class="sub">Part of</span><a href="review-section.html">Harm and recovery</a></p>'
        '<p class="prose">A creature takes Daze from strain and shock. A Daze above its Poise leaves it <a href="review-entry.html">Spent</a> until it takes a <a href="review-entry.html">Breather</a>.</p>'
        + select("Kind", "Pool", "Condition", "Skill") + field("Name", "Daze")
        + '<p class="stack">' + line("Compare with page 12", "review-page", "book") + line("Edit the text", "review-edit") + "</p>",
        '<div class="pair-btns">' + line("Leave out", "review-section") + go("Accept", "review-section") + "</div>"))

    page("review-edit", "Edit the text", screen(
        review_top("Edit Daze", "Fix what was read wrongly", "review-entry"),
        field("Name", "Daze") + field("Text", "A creature takes Daze from strain and shock.", "area"),
        go("Save and accept", "review-section")))

    page("review-page", "Book page, admin", screen(
        review_top("Page 12", BOOK, "review-entry"),
        '<div class="book-page"><h2>Daze</h2><p>A creature takes Daze from strain and shock. A Daze above its Poise leaves it Spent until it takes a Breather.</p><p class="folio">12</p></div>',
        line("Back to the entry", "review-entry")))

    page("review-finish", "Finish the check", screen(
        review_top("Finish?", "Nothing is lost by waiting", "review"),
        '<p class="lead">41 entries will be used at the table. <b>7 will be left out:</b></p>'
        + rows(row("2 pools", "Vigour, Daze", "review-section") + row("1 test type", "Saving throw", "review-section")
               + row("4 talents", "See list", "review-section"))
        + '<p class="sub gap-top">Without the pools the sheet cannot count harm. Without the test type there is no Declare button. You can reopen this check later.</p>',
        go("Accept these 7 and finish", "review-done") + line("Finish without them", "review-done")))

    page("review-done", "Rulebook saved", screen(
        top("Rulebook saved", "48 entries in use", role="admin"),
        f'<p class="lead">{flag("ok", "ok", "Everyone can now search " + BOOK + ".")}</p>'
        "<h2>What next</h2>"
        '<ul class="choices">'
        + choice("Start a campaign", "Play yourself, alone or with others", "new-campaign", "plus", "next")
        + choice("Give someone an invite code", "They start their own campaign", "invite", "paper")
        + choice("Try the search", "See what players will find", "rules", "search")
        + "</ul>",
        line("Back to the checklist", "admin")))

    # ---------------------------------------------------------------- sheet details
    def link_block(title, items):
        return f"<h2>{title}</h2>" + rows(items)

    page("character", "Sheet: character", screen(
        top("Wren Aldous", "Lamp Warden", status="synced"),
        '<p class="sub gap-top">Tap anything to read its rule.</p>'
        + link_block("Attributes", row("Nerve", "3", "rule-nerve") + row("Might", "2", "rule-climb") + row("Wits", "3", "rule-listen"))
        + link_block("Skills", row("Climb", "1", "rule-climb") + row("Listen", "2", "rule-listen") + row("Persuade", "1", "rule-persuade"))
        + link_block("Talents", row("Lamplight Vow", "Talent", "rule-lamplight-vow") + row("Steady Hands", "Talent", "rule-steady-hands"))
        + link_block("Gear", row("Billhook", "Hooking", "rule-billhook") + row("Hand crossbow", "Ranged", "rule-hand-crossbow")
                     + row("Lantern oil", "3, your own note", "gear-note"))
        + "<h2>Card</h2><p class=\"sub\">Home Saltmarsh. Keywords Warden, Lampborn.</p><p>Raised among the causeway lamps, you keep the vigil others forgot.</p>"
        + '<p class="stack">' + line("Edit character", "create-card") + "</p>",
        k.sheet_dock(go("Declare test", "declare", "btn primary"), ("Back to pools", "play")), "Sheet"))

    page("gear-note", "Your own item", screen(
        top("Lantern oil", "Your own item", back="character"),
        field("Name", "Lantern oil") + field("How many", "3", "number")
        + field("Your note", "Bought from the ferrywoman. Burns one night per flask.", "area")
        + '<p class="sub">Not in the rulebook, so there is no rule text.</p>',
        go("Save", "character")))

    page("add-condition", "Add a condition", screen(
        top("Add a condition", "Wren Aldous", back="play"),
        field("Or write your own", "", "text")
        + '<h2>From the rules</h2><ul class="choices">'
        + choice("Shaken", "Minus 1 on Nerve tests", "play") + choice("Spent", "Cannot attack", "play")
        + '</ul><p class="gap-top"><a class="link" href="rules.html">Read about conditions</a></p>',
        line("Cancel", "play")))

    # ---------------------------------------------------------------- rules
    def rule_rows(prefix, slugs):
        return "".join(row(RULES[s][0], RULES[s][1], f"{prefix}rule-{s}") for s in slugs)

    def results(prefix):
        items = ""
        for key, (title, kind, _, number, text, _, _) in RULES.items():
            if key == "gloom" and not prefix:
                continue
            plain = text[0]
            while "<" in plain:
                start = plain.index("<")
                plain = plain[:start] + plain[plain.index(">", start) + 1:]
            mark = ""
            if prefix and key == "daze":
                mark = f' {flag("ink", "note", "Edited")}'
            items += hit(title + mark, f"{kind}, page {number}", plain, f"{prefix}rule-{key}")
        if prefix:
            items += hit("Winded " + flag("plain", "ban", "Off"), "Condition, page 13", "Turned off for this campaign.", "gm-rule-winded")
        return items

    def search_screen(prefix, query="", role="player"):
        value = f' value="{query}"' if query else ""
        shown = ""
        items = results(prefix)
        if query:
            items = items.replace("<li>", "<li hidden>")
            for key in ("daze", "daze-above-poise"):
                marker = f'<li hidden><a class="row hit-row" href="{prefix}rule-{key}.html">'
                items = items.replace(marker, marker.replace("<li hidden>", "<li>"))
        else:
            shown = " hidden"
        idle = " hidden" if query else ""
        add = line("Add a missing rule", "gm-rule-add", "plus") if role == "gm" else ""
        return screen(
            top("Rules", BOOK, role=role),
            f'<label class="field searchbox">Search rules<input type="search" data-filter placeholder="Try daze, climb or hook"{value}></label>'
            f'<ul class="rows" data-results{shown}>{items}</ul>'
            '<p class="lead" data-none hidden>No rule by that name. Try a shorter word. The GM or admin can add one.</p>'
            f"<div data-idle{idle}><h2>Looked up this session</h2>"
            + rows(rule_rows(prefix, ("spent", "breather", "lamplight-vow")))
            + "<h2>Browse the book</h2>"
            + rows(rule_rows(prefix, ("harm-and-recovery", "nerve", "climb", "billhook")))
            + "</div>", add, "Rules", role=role)

    page("rules", "Rules", search_screen(""))
    page("rules-results", "Rules search results", search_screen("", "daz"))
    page("rules-empty", "No rule found", screen(
        top("Rules", BOOK),
        '<label class="field searchbox">Search rules<input type="search" value="grapnel"></label>'
        '<p class="lead">No rule by the name "grapnel".</p><ul class="choices lead">'
        + choice("Clear the search", "Browse the book instead", "rules")
        + choice("Make a note of it", "Keeps your question in the journal", "journal") + "</ul>",
        "", "Rules"))

    def entry_page(key, prefix="", role="player"):
        title, kind, part, number, text, sections, connected = RULES[key]
        body = ""
        if part:
            body += f'<p class="crumb"><span class="sub">Part of</span><a href="{prefix}rule-{part}.html">{RULES[part][0]}{icon("go", 14)}</a></p>'
        prose = "".join(f'<p class="prose">{p}</p>' for p in text)
        if prefix:
            prose = prose.replace('href="rule-', 'href="gm-rule-')
        body += prose
        if sections:
            body += "<h2>Sections</h2>" + rows(rule_rows(prefix, sections))
        if connected:
            body += "<h2>Connected</h2>" + rows(rule_rows(prefix, connected))
        body += '<p class="stack">' + line(f"Open rulebook page {number}", f"{prefix}page", "book") + "</p>"
        dock = ""
        if role == "gm":
            dock = '<div class="pair-btns">' + line("Turn off", "gm-rule-winded") + go("Edit this rule", "gm-rule-edit") + "</div>"
        return screen(top(title, f"{kind}, {BOOK}", back=f"{prefix}rules", role=role), body, dock, "Rules", role=role)

    for key in RULES:
        if key != "gloom":
            page(f"rule-{key}", RULES[key][0], entry_page(key))
        page(f"gm-rule-{key}", f"{RULES[key][0]}, GM", entry_page(key, "gm-", "gm"))
    page("rule-light", "Rule entry by day", entry_page("daze"), theme="light")

    def book_page(prefix, role):
        return screen(
            top("Page 12", BOOK, back=f"{prefix}rules", role=role),
            '<div class="book-page"><h2>Harm and recovery</h2><p>Harm is counted in two ways. Vigour marks wounds to the body and Daze marks strain and shock.</p>'
            '<h3>Daze</h3><p>A creature takes Daze from strain and shock. A Daze above its Poise leaves it Spent until it takes a Breather.</p>'
            '<h3>Spent</h3><p>A Spent creature can move and speak, but cannot attack until it takes a Breather.</p><p class="folio">12</p></div>'
            '<p class="sub gap-top">Invented sample page. The app shows the player edition of your own book here.</p>',
            '<div class="pair-btns">' + line("Page 11", f"{prefix}page") + line("Page 13", f"{prefix}page") + "</div>", "Rules", role=role)

    page("page", "Rulebook page", book_page("", "player"))
    page("gm-page", "Rulebook page, GM", book_page("gm-", "gm"))

    page("gm-rules", "Rules, GM", search_screen("gm-", role="gm"))
    page("gm-rule-winded", "Turned off rule", screen(
        top("Winded", "Condition, turned off", back="gm-rules", role="gm"),
        f'<p class="lead">{flag("plain", "ban", "Turned off by the group")}. Players see it struck through and it is not offered on sheets.</p>'
        '<p class="prose off"><s>A winded creature cannot run until it takes a Breather.</s></p>'
        '<p class="stack">' + line("Open rulebook page 13", "gm-page", "book") + "</p>",
        go("Turn it on again", "gm-rules"), "Rules", role="gm"))
    page("gm-rule-edit", "Edit a rule", screen(
        top("Edit Daze", "For this campaign only", back="gm-rule-daze", role="gm"),
        field("Name", "Daze") + field("Text at our table", "A creature takes Daze from strain and shock. At our table, a Breather clears half.", "area")
        + '<p class="sub">The book text stays. You can go back to it at any time.</p>'
        + '<p class="stack">' + line("Use the book text again", "gm-rule-daze", "undo") + "</p>",
        go("Save", "gm-rule-daze")))
    page("gm-rule-add", "Add a rule", screen(
        top("Add a rule", "For this campaign only", back="gm-rules", role="gm"),
        field("Name", "Grapnel") + select("Kind", "Gear", "Condition", "Skill", "House rule")
        + field("Text", "", "area") + segmented("Who can read it?", "seen", ("Everyone", "GM only")),
        go("Add the rule", "gm-rules")))

    # ---------------------------------------------------------------- party and journal
    def mate(name, detail, cls, ic, tag):
        return f'<li class="mate"><div><h3>{name}</h3><p class="sub">{detail}</p></div><span class="tag {cls}">{icon(ic, 16)}{tag}</span></li>'

    def party_screen(role):
        mates = (mate("Osk Ferrow", "Shares Vigour", "harm", "harm", "3 of 8 lost")
                 + mate("Bryn Cotter", "Shares Vigour and talents", "plain", "shield", "Unhurt")
                 + mate("Ilse Varn", "Stand-in today: Pia. Shares nothing", "plain", "lock", "Private")
                 + mate("Tam Rudd", "Playing on paper", "plain", "paper", "On paper"))
        extra = line("Show the room code", "room-code")
        if role == "player":
            extra = line("Change what I share", "share") + extra
        return screen(
            top("Party", "Causeway Nights. 4 of 5 use Hireling.", role=role),
            f'<ul class="pools">{pool("party", "Resolve dice", 3, 5, "held", scope="party")}</ul>'
            f'<h2>{"Characters" if role == "gm" else "What the others share with you"}</h2>{rows(mates)}'
            f'<div class="stack">{extra}</div>', "", "Party", role=role)

    page("party", "Party", party_screen("player"))
    page("gm-party", "Party, GM", party_screen("gm"))

    page("share", "Change what I share", screen(
        top("What I share", "Wren Aldous", back="party"),
        '<ul class="picks"><li>' + check("Vigour", "Party can see it") + "</li><li>" + check("Daze", "Only you", False)
        + "</li><li>" + check("Talents", "Only you", False) + "</li></ul>",
        go("Save", "party")))

    def entry(time, text, meta, cls, ic, tag, note=False):
        return (f'<li class="entry{" note-entry" if note else ""}"><span class="time">{time}</span><div><p>{text}</p>'
                f'<p class="sub">{meta}</p></div><span class="tag {cls}">{icon(ic, 16)}{tag}</span></li>')

    def journal_screen(role):
        href = "gm-rule-lamplight-vow" if role == "gm" else "rule-lamplight-vow"
        items = (entry("19:30", "Session 4 started. Spark refilled.", "Confirmed by Mira", "party", "party", "Party")
                 + entry("19:42", "The toll keeper wants a token, not coin.", "Bryn's note", "party", "party", "Party", True)
                 + entry("20:14", f'<a href="{href}.html">Lamplight Vow</a> applied to a saving throw.', "Logged by Hireling", "plain", "lock", "Only you")
                 + entry("20:31", "Vigour 0 to 2 lost.", "Logged by Hireling", "plain", "lock", "Only you")
                 + entry("20:40", "Ask the ferrywoman about the seventh beacon.", "Your note", "plain", "lock", "Only you", True))
        past = "gm-session-past" if role == "gm" else "session-past"
        compose = ('<form class="compose">'
                   + segmented("Who can see the new note?", "vis", (icon("lock", 16) + "Only you", icon("party", 16) + "Party"), extra="two")
                   + '<div class="add-note"><label class="field">Add a note<input type="text"></label>' + btn("Add") + "</div></form>")
        return screen(
            top("Journal", "Session 4, today", role=role),
            "<h2>Session 4, today</h2>" + f'<ul class="rows timeline">{items}</ul>'
            + "<h2>Past sessions</h2>"
            + rows(row("Session 3", "7 December, 2 h 40 min", past) + row("Session 2", "30 November", past)
                   + row("Session 1", "23 November", past)),
            compose, "Journal", role=role)

    page("journal", "Journal", journal_screen("player"))
    page("gm-journal", "Journal, GM", journal_screen("gm"))

    def past_screen(role):
        back = "gm-journal" if role == "gm" else "journal"
        items = (entry("19:28", "Session 3 started.", "Confirmed by Mira", "party", "party", "Party")
                 + entry("20:05", "The causeway lamps went out one by one.", "Ilse's note", "party", "party", "Party", True)
                 + entry("21:50", "Vigour 3 to 1 lost after care.", "Logged by Hireling", "plain", "lock", "Only you")
                 + entry("22:08", "Session 3 ended.", "Ended by the GM", "party", "party", "Party"))
        return screen(top("Session 3", "7 December, read only", back=back, role=role),
                      f'<ul class="rows timeline">{items}</ul>', line("Back to today", back), "Journal", role=role)

    page("session-past", "Past session", past_screen("player"))
    page("gm-session-past", "Past session, GM", past_screen("gm"))

    # ---------------------------------------------------------------- settings, leave, sessions
    page("settings", "Settings", screen(
        top("Settings", "This phone, Wren Aldous", back="play"),
        '<ul class="picks"><li>' + check("Keep the screen on", "So reminders are seen. Needs a secure connection.") + "</li><li>"
        + check("Show my introduction", "Others see it on your character card.") + "</li></ul>"
        + select("Colours", "Follow this phone", "Tavern night", "Tavern day")
        + field("New PIN, 6 digits or more", "", "password") + field("New PIN again", "", "password")
        + '<p class="stack">' + btn("Set PIN") + "</p>"
        + '<p class="sub gap-top">No PIN set. The admin can reset a forgotten one.</p>',
        line("Leave", "leave", "undo")))

    page("leave", "Leave", screen(
        top("Leave", "Pick how far", back="play"),
        '<ul class="choices lead">'
        + choice("Back to the start page", "You stay Wren Aldous. Continue brings you back", "start", "home", "next")
        + choice("Free this character", "Someone else can take it. Your sheet is kept", "leave-confirm", "undo")
        + "</ul>",
        line("Cancel", "play")))

    page("leave-confirm", "Free this character", screen(
        top("Free Wren Aldous?", "The sheet stays in the campaign", back="leave"),
        '<div class="grow"></div><p>2 changes on this phone are not sent yet. Leaving discards them.</p>',
        line("Leave and discard", "start") + go("Stay", "play")))

    page("session", "Pause or end session", screen(
        top("Session 4", "Running for 1 h 20 min", back="play"),
        '<ul class="choices lead">'
        + choice("Pause", "Food break. Nothing changes, nothing is reset", "paused", "pause")
        + choice("End session", "Done for today. You see a summary first", "session-end", "ok")
        + "</ul>"
        '<p class="sub gap-top">Alone or without a GM, any player can do both. With a GM, only the GM can, and you can still leave.</p>',
        line("Keep playing", "play")))

    page("paused", "Paused", screen(
        top("Paused", "Session 4, since 20:45"),
        '<p class="lead">Sheets, scene and journal are kept. You can still read the rules and write notes.</p>'
        '<ul class="choices lead">' + choice("Resume session", "Carry on where you stopped", "play", "go", "next")
        + choice("End session", "Done for today", "session-end", "ok") + choice("Start page", "Leave this open and go", "start", "home") + "</ul>",
        "", "Sheet"))

    page("session-end", "End the session", screen(
        top("End session 4?", "2 h 40 min, 5 players", back="session"),
        "<h2>Kept for next time</h2>"
        + rows('<li class="mate"><span>Vigour lost, conditions, gear</span>' + flag("ok", "ok", "Kept") + "</li>"
               '<li class="mate"><span>Journal and notes</span>' + flag("ok", "ok", "Kept") + "</li>"
               '<li class="mate"><span>Enemies in Toll house</span>' + flag("ok", "ok", "Kept") + "</li>")
        + field("One line for next time (optional)", "We crossed the toll house. The token is still missing."),
        go("End session", "ended") + line("Not yet", "play")))

    page("ended", "Session ended", screen(
        top("Session 4 ended", "Causeway Nights"),
        '<p class="lead">"We crossed the toll house. The token is still missing."</p>'
        '<ul class="choices lead">' + choice("Start session 5", "Next time. You check the refills first", "resume", "go", "next")
        + choice("Read the journal", "Everything from today", "journal", "log") + choice("Start page", "Close up", "start", "home") + "</ul>"))

    page("resume", "Start a session", screen(
        top("Start session 5", "Last time: 14 December", back="ended"),
        '<p class="lead">"We crossed the toll house. The token is still missing."</p>'
        "<h2>Refill at the start?</h2>"
        '<p class="sub">From your rulebook. Nothing changes until you confirm.</p>'
        '<ul class="picks"><li>' + check("Spark to full", "Wren: 1 to 2") + "</li><li>"
        + check("Resolve dice to 3", "Party: now 1") + "</li><li>" + check("Clear Daze", "Wren: 1 to 0") + "</li><li>"
        + check("Restore Vigour", "Off in this rulebook", False) + "</li></ul>",
        go("Start session 5", "play")))

    page("gm-leave", "Leave, GM", screen(
        top("Leave", "You run this game", back="gm", role="gm"),
        '<ul class="choices lead">'
        + choice("Back to the start page", "You stay GM. Continue brings you back", "start", "home", "next")
        + choice("Hand over the GM seat", "Another phone takes it with a code", "gm-handover", "people")
        + "</ul>", line("Cancel", "gm")))

    page("gm-handover", "Hand over the GM seat", screen(
        top("Hand over", "GM seat", back="gm-leave", role="gm"),
        '<p class="code">GM-58-OTTER</p><p class="sub">The new GM taps Join a table and types this code. Your phone loses the GM view then. Works once.</p>',
        go("Done", "gm")))

    # ---------------------------------------------------------------- character creation
    steps = (("card", "Card"), ("attributes", "Attributes"), ("skills", "Skills"), ("talents", "Talents"),
             ("gear", "Gear"), ("pools", "Pools"))

    def step_page(index, body):
        slug, title = steps[index]
        links = "".join(
            f'<a href="create-{s}.html"{" aria-current=step" if i == index else ""} aria-label="Step {i + 1}: {t}">{i + 1}</a>'
            for i, (s, t) in enumerate(steps))
        back = f"create-{steps[index - 1][0]}" if index else "create"
        following = f"create-{steps[index + 1][0]}" if index + 1 < len(steps) else "create-done"
        label = f"Next: {steps[index + 1][1]}" if index + 1 < len(steps) else "Finish"
        page(f"create-{slug}", f"Create: {title}", screen(
            top(title, f"Step {index + 1} of 6. Saved as you go.", back=back),
            f'<nav class="steps" aria-label="Steps">{links}</nav>' + body,
            '<div class="pair-btns">' + line("Back", back) + go(label, following) + "</div>"))

    page("create", "Create a character", screen(
        top("New character", "No rule or point checking", back="claim"),
        '<p class="lead">How do you want to start? Everything can be changed later.</p><ul class="choices lead">'
        + choice("Start empty", "Fill in six short steps", "create-card", "plus", "next")
        + choice("Start from an archetype", "The book fills in the basics", "create-archetype", "sheet")
        + choice("Take a ready-made one", "A finished sheet, imported by the admin", "claim", "people")
        + "</ul>"))

    page("create-archetype", "Choose an archetype", screen(
        top("Archetype", "Fills steps 2 to 5", back="create"),
        '<ul class="choices lead">'
        + choice("Lamp Warden", "Nerve 3. Lamplight Vow. Billhook", "create-card")
        + choice("Guild Runner", "Wits 3. Steady Hands. Hand crossbow", "create-card")
        + choice("Ferry Hand", "Might 3. Climb. Rope", "create-card")
        + "</ul>", line("Start empty instead", "create-card")))

    step_page(0, field("Name", "Wren Aldous") + field("Calling", "Lamp Warden") + field("Home", "Saltmarsh")
              + field("Keywords", "Warden, Lampborn", hint="Separate with commas. Reminders can match them.")
              + '<label class="field">Portrait<input type="file" accept="image/*"></label>'
              + field("Introduction", "Raised among the causeway lamps, you keep the vigil others forgot.", "area",
                      "Others at the table can see this.")
              + field("Background", "", "area", "Only you, unless you share it."))

    def counter(label, value, rule):
        return (f'<li class="counter"><span>{label}</span><input type="number" inputmode="numeric" value="{value}" aria-label="{label}">'
                f'<a class="info" href="rule-{rule}.html" aria-label="Read about {label}">{icon("book", 22)}</a></li>')

    step_page(1, '<ul class="gap-top">' + counter("Nerve", 3, "nerve") + counter("Might", 2, "climb") + counter("Wits", 3, "listen")
              + counter("Nimbleness", 2, "hand-crossbow") + "</ul>"
              + field("Add your own attribute", "") + '<p class="stack">' + btn(icon("plus") + "Add") + "</p>")

    step_page(2, field("Find a skill", "", "search") + '<ul class="gap-top">' + counter("Climb", 1, "climb")
              + counter("Listen", 2, "listen") + counter("Persuade", 1, "persuade") + "</ul>"
              + field("Not in the book? Write it", "") + '<p class="stack">' + btn(icon("plus") + "Add") + "</p>")

    def pick(label, hint, rule, on):
        return (f'<li>{check(label, hint, on)}<a class="head-btn" href="rule-{rule}.html">{icon("book", 20)}<span>Read</span></a></li>')

    step_page(3, field("Find a talent", "", "search") + '<ul class="picks gap-top">'
              + pick("Lamplight Vow", "Helps a companion nearby", "lamplight-vow", True)
              + pick("Steady Hands", "Work in dark and rain", "steady-hands", True) + "</ul>"
              + field("Not in the book? Write its name", "") + field("What it does", "", "area")
              + '<p class="stack">' + btn(icon("plus") + "Add talent") + "</p>")

    step_page(4, field("Find gear", "", "search") + '<ul class="picks gap-top">'
              + pick("Billhook", "Hooking", "billhook", True) + pick("Hand crossbow", "Ranged", "hand-crossbow", True) + "</ul>"
              + field("Anything else", "Lantern oil") + field("How many", "3", "number")
              + '<p class="stack">' + btn(icon("plus") + "Add item") + "</p>")

    step_page(5, '<p class="lead">Set the maximum. Leave out pools you do not have.</p><ul class="picks">'
              '<li>' + check("Vigour", "Starts with none lost") + '<input class="max-in" type="number" value="8" aria-label="Vigour maximum"></li>'
              '<li>' + check("Daze", "Starts with none taken") + '<input class="max-in" type="number" value="6" aria-label="Daze maximum"></li>'
              '<li>' + check("Spark", "Starts full") + '<input class="max-in" type="number" value="2" aria-label="Spark maximum"></li>'
              '<li>' + check("Corruption", "Starts at 0. Not for every character", False) + '<input class="max-in" type="number" aria-label="Corruption maximum"></li>'
              "</ul>" + field("Own pool, name", "") + '<p class="stack">' + btn(icon("plus") + "Add pool") + "</p>")

    page("create-done", "Character ready", screen(
        top("Wren Aldous is ready", "Lamp Warden"),
        '<p class="lead">Change anything later under Sheet, Character.</p><ul class="choices lead">'
        + choice("Open my sheet", "Start playing", "play", "sheet", "next")
        + choice("Read the card again", "Check name and introduction", "create-card", "note")
        + "</ul>"))

    # ---------------------------------------------------------------- GM
    def npc(name, filled, total, selected=False, down=False, cond=""):
        state = f'<a class="chip" href="gm-rule-{cond.lower()}.html">{cond}{icon("go", 14)}</a>' if cond else ""
        if down:
            state += flag("ink", "down", "Down")
        return (f'<li class="npc{" is-down" if down else ""}"><label><input type="checkbox"{" checked" if selected else ""}><span class="name">{name}</span></label>{state}'
                f'{sr(f"{filled} of {total} damage")}<button type="button" class="track">{boxes("harm", filled, total)}{sr(f"Correct damage on {name}")}</button></li>')

    def player(name, cls, ic, text):
        return f'<li class="mate"><span>{name}</span><span class="tag {cls}">{icon(ic, 16)}{text}</span></li>'

    amounts = "".join(btn(str(n), "btn line num-btn", f'aria-pressed="{str(n == 2).lower()}"') for n in (1, 2, 3, 4, 5))

    page("gm", "GM table", screen(
        top("Table", "Session 4, GM", role="gm", status="synced"),
        '<div class="gm-cols"><div>'
        '<section class="card-panel scene-card" aria-labelledby="scene">'
        f'<p class="flag gm">{icon("gm", 16)}GM only</p><h2 id="scene">Scene: Toll house</h2>'
        '<p class="sub">A scene is the place or moment you play now. It holds its enemies and your notes. Change scene and this one is kept as it is.</p>'
        '<div class="row-actions">' + line("Change scene", "scenes") + line("New scene", "scene-new", "plus") + "</div></section>"
        '<h2 class="gap-top">Wights, group of 4</h2>'
        + rows(npc("Wight 1", 3, 3, down=True) + npc("Wight 2", 1, 3, True) + npc("Wight 3", 0, 3, True, cond="Shaken") + npc("Wight 4", 0, 3, True))
        + "<h2 class=\"gap-top\">Single</h2>" + rows(npc("Toll keeper", 6, 6))
        + '<div class="hit"><p><b>3 selected.</b> One attack, logged on each.</p>'
        f'<div class="amounts" role="group" aria-label="Damage to each">{amounts}</div>'
        + btn("Log 2 damage on 3", "btn primary") + "</div>"
        + '<div class="stack">' + line("Add enemies", "enemy-add", "plus") + "</div></div><div>"
        + '<h2 class="gap-top">Shared pools</h2><ul class="pools compact">'
        + pool("party", "Resolve dice", 3, 5, "held", scope="party", compact=True).replace('href="rule-', 'href="gm-rule-')
        + pool("gm", "Gloom", 2, 6, "held", scope="GM only", compact=True).replace('href="rule-', 'href="gm-rule-') + "</ul>"
        + '<h2 class="gap-top">Players</h2>'
        + rows(player("Wren", "ink", "ok", "Passed") + player("Osk", "ink", "no", "Failed") + player("Bryn", "plain", "dot", "Declared")
               + player("Ilse", "plain", "clock", "Sent, waiting") + player("Tam", "plain", "paper", "On paper"))
        + '<h2 class="gap-top">Ask for a test</h2><div class="pair">' + select("Test", "Dread test", "Saving throw") + field("Difficulty", "3", "number")
        + "</div>" + btn("Send to all players", "btn line full")
        + "</div></div>",
        '<div class="pair-btns">' + line("Undo", "gm", "undo") + line("Pause or end session", "gm-session", "pause") + "</div>",
        "Table", role="gm"), wide=True)

    page("gm-session", "Pause or end, GM", screen(
        top("Session 4", "You are the GM", back="gm", role="gm"),
        '<ul class="choices lead">'
        + choice("Pause", "Break. Players see Paused, nothing changes", "gm-paused", "pause")
        + choice("End session", "Done for today. You see a summary first", "session-end", "ok")
        + "</ul>", line("Keep playing", "gm")))

    page("gm-paused", "Paused, GM", screen(
        top("Paused", "Session 4", role="gm"),
        '<ul class="choices lead">' + choice("Resume session", "Carry on where you stopped", "gm", "go", "next")
        + choice("End session", "Done for today", "session-end", "ok") + "</ul>", "", "Table", role="gm"))

    page("scenes", "Scenes", screen(
        top("Scenes", "One is running at a time", back="gm", role="gm"),
        '<p class="lead">A scene is a place or moment: a fight, a conversation, a room. It keeps its own enemies and notes.</p>'
        + rows(row("Toll house", flag("ok", "ok", "Running") + " 5 enemies", "gm") + row("The causeway", "Done, 2 enemies down", "gm")
               + row("Ferry landing", "Not started", "gm")),
        go("New scene", "scene-new", "btn primary full", "plus"), "Table", role="gm"))

    page("scene-new", "New scene", screen(
        top("New scene", "Only the name is needed", back="scenes", role="gm"),
        field("Scene name", "The seventh beacon") + field("Your notes", "", "area", "Only the GM sees these."),
        go("Start this scene", "gm")))

    page("enemy-add", "Add enemies", screen(
        top("Add enemies", "Scene: Toll house", back="gm", role="gm"),
        field("Name", "Wight") + field("How many", "4", "number") + field("Damage each can take", "3", "number"),
        go("Add to the scene", "gm")))

    # ---------------------------------------------------------------- index
    def journey(title, what, items):
        links = "".join(row(label, "", href) for label, href in items)
        return f'<h2>{title}</h2><p class="sub">{what}</p>{rows(links)}'

    page("index", "Mockup index", screen(
        '<header><div><h1>Hireling mockups</h1><p class="sub">Invented content. Pick a journey and tap through.</p></div></header>',
        journey("1. Look up a fact", "Search is in every header. Rules is in every bar.",
                (("Start on the sheet", "play"), ("Type in the search", "rules"), ("Search results", "rules-results"),
                 ("Read an entry", "rule-daze"), ("Open the book page", "page"), ("Nothing found", "rules-empty")))
        + journey("2. From nothing to a campaign", "For whoever runs the server.",
                  (("A brand new server", "start-empty"), ("Admin checklist, empty", "admin-first"), ("Upload a rulebook", "admin-upload"),
                   ("Check what was read", "review"), ("A section and its sub-sections", "review-section"),
                   ("Finish the check", "review-finish"), ("What next", "review-done"), ("Admin checklist", "admin"),
                   ("Invite code with instructions", "invite")))
        + journey("3. Join a table", "A player with a room code.",
                  (("Start page", "start"), ("Join", "join"), ("Choose a character", "claim"), ("The sheet", "play")))
        + journey("4. Play alone", "No GM: notebook, lookup and character sheet.",
                  (("Start a campaign", "new-campaign"), ("Campaign started", "campaign-ready"), ("Create a character", "create"),
                   ("Sheet", "play"), ("Journal", "journal")))
        + journey("5. Create a character", "Six steps, free text always possible.",
                  (("How to start", "create"), ("1 Card", "create-card"), ("2 Attributes", "create-attributes"),
                   ("3 Skills", "create-skills"), ("4 Talents", "create-talents"), ("5 Gear", "create-gear"),
                   ("6 Pools", "create-pools"), ("Ready", "create-done")))
        + journey("6. Use the sheet", "Every skill, talent and condition opens its rule.",
                  (("Sheet, play", "play"), ("Sheet, character", "character"), ("A condition's rule", "rule-shaken"),
                   ("Party", "party"), ("Settings", "settings"), ("Leave", "leave")))
        + journey("7. Run a game as GM", "Table, scenes and rule changes.",
                  (("GM table", "gm"), ("Scenes", "scenes"), ("Add enemies", "enemy-add"), ("Rules, GM", "gm-rules"),
                   ("Edit a rule", "gm-rule-edit"), ("A rule turned off", "gm-rule-winded"), ("Add a rule", "gm-rule-add")))
        + journey("8. Pause, end, come back", "From the header menu.",
                  (("Pause or end", "session"), ("Paused", "paused"), ("End the session", "session-end"),
                   ("Ended", "ended"), ("Start the next one", "resume"), ("Past sessions", "journal")))
        + journey("Sheet states approved earlier", "Unchanged apart from the new header and bar.",
                  (("After a change", "changed"), ("Offline", "offline"), ("A reminder", "reminder"),
                   ("Declare a test", "declare"), ("By day", "play-light"), ("Limits and long names", "states")))))
