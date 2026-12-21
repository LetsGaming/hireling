# TTRPG Session Companion: Technical Spec

Dec 13, 2026 · @Dom

*Wrath & Glory is the first system; the engine is system-agnostic. Analog-first, assistance-only.*

Examples in this document use an invented system, Emberdeep. The product name is Hireling.

## Overview & goals

A companion for tabletop RPG sessions that assists an analog table without replacing it: it holds hidden information, surfaces the right reminder at the right moment, and makes rule lookups show their connections. It never rolls dice, resolves mechanics, or lets the game be played inside it. The engine is system-agnostic. Wrath & Glory is the first system, delivered as pure data.

**Goals**

- Track per-character and shared state (pools, conditions) and resume a session exactly where it stopped.
- Surface ability reminders contextually (for example a passive aura on a Dread test) without forcing action.
- Make rules lookup show connected rules, not just the matched entry.
- Keep each player's view limited to what their character knows.
- Add a new system by importing its rulebook and authoring data, never by changing code.

**Guiding principles**

- Analog-first: the table is the source of truth; the tool is a mirror you can walk away from. No action blocks on it; a dead phone costs nothing.
- One glance: mid-encounter a player looks at the phone for about a second, and that must give the answer.
- Assistance, never a VTT: anything that lets the game be played in the tool is out of scope.
- Accretive, not prepped: starts nearly empty and useful; content accumulates from play.
- One-time setup only: rulebook import (per system), character import (per campaign), adventure import (per adventure), rule overrides. Nothing per-session.
- No LLM and no machine-learning model in the product.

## Architecture & core model

Three cleanly separated layers:

1. **Engine (system-agnostic)**: generic primitives: entities, scoped resource pools, conditions, test categories, keywords, abilities with trigger-rules, items and traits, rule entries with edges, Assets, visibility scopes and the event log. Knows no game-specific meaning.
2. **System definition (data)**: one document per game declaring that game's pools, conditions, skills, test categories, keyword vocabulary, ability, item and entity schemas, character card fields and rule graph. Wrath & Glory is the first.
3. **Session runtime**: one event stream per session; the server computes each viewer's projection from it.

The decisive choice: the engine is a knowledge-and-state graph, not a rules engine. Because play is analog and the tool never resolves dice, it only needs to know that a categorized test happened and, when someone records it, whether it passed or failed. It does not need to know how any system's dice work. System-agnostic therefore collapses from "simulate every system's mechanics" to "store every system's vocabulary and relationships", which is declarative data. Even procedural rules are modeled as described edges plus optional reminders, never executed.

Two ways populate a system definition, both producing the same data: the coded importer (accelerator) and hand-authoring (always works, accretive). The importer is never a gate: if it chokes on a book, you fall back to authoring.

**Agnostic rule.** Nothing specific to one game exists outside data. Engine, API and interface code contain no system terms; every label, pool, sheet layout, card field and test category on screen is rendered from the system definition. Rulebook, character-sheet and adventure layouts are extraction profiles, which are data too.

## Engine data model (primitives)

| Primitive | What it is | Emberdeep examples |
| --- | --- | --- |
| Entity | A character or NPC with named attributes | Player character, Marsh Wight |
| Attribute | A named stat on an entity | Might, Wits; skills |
| Resource pool | Named numeric pool with bounds, scope level, role, mark, thresholds, reset rule | Vigour, Daze, Spark (per character); Resolve dice (party); Gloom (GM) |
| Condition | A toggleable state on an entity | Shaken, or a free-text modifier |
| Test category | A kind of check that events key off, with its governing attribute and outcomes | Saving throw, Dread test |
| Keyword / tag | Vocabulary driving conditional rules and filters | WARDEN, UNDEAD |
| Ability | A named capability: a list of trigger-rules | Lamplight Vow |
| Item | Gear with tagged traits | Hand crossbow (Reload) |
| Rule entry | Lookup entry: summary, full text, page reference, typed edges | Daze, Spent, Breather |
| Asset | A reusable definition promoted from an instance | a Marsh Wight template |
| Character card | The publicly visible fields of a character: name, portrait, short facts, introduction | Calling, Home, Keywords |
| Scope | Visibility tag on any fact | hidden NPC stats |
| Fact, Note | A piece of information that can be revealed or shared | a clue, a journal note |
| Scene | A room or encounter grouping entities and, when the GM opts in, zones | Toll house |
| Event | Append-only record of a state change | damage logged, condition applied |

A pool has a **scope level** (per entity, per party, or GM) and a **role** (harm, own, party, GM) that fixes its colour and shape. Its **thresholds** name values that change the character's state, so the interface can mark them without knowing the game. Keywords are first-class because many rules and triggers apply conditionally on them. Every card field except the name is optional, because not every system has portraits, introductions or a home world.

A **derived value** is a number of a sheet that follows from others, held in the definition as a label and a formula in data (attributes, skills and numeric card fields with factors, a constant, halving and a minimum). A printed or typed value wins over the formula, and can be given back to it. A derived value may also name a pool, as its maximum. There is no expression language.

The instance also stores, outside the game primitives: campaigns, seats (player and GM), devices with their tokens (one for each campaign a phone joined), room codes and invite codes, and uploaded files.

Scenes are created as free text during play or come from an imported adventure.

Entities can be added as a group, such as six wights in one step. Each member stays its own entity with its own pools and conditions. The group only bundles them: one attack that hits several members is logged against the chosen members in one step.

## Trigger system

Abilities do not encode effects the engine executes; they declare trigger-rules that surface at the right moment. Each rule has:

- **event**: the test category or game event it reacts to, and whether it fires when the test is declared, passed or failed
- **scope**: self, ally aura (with range) or party
- **condition**: a declarative predicate (keyword filters, numeric ranges, in range)
- **type**: informational or call to action (CTA)
- **effect text**: what to show

**Who sees it: the owner of the ability.** A reminder appears on the phone of the player whose ability applies, including when another character is testing. That player tells the table.

Two types:

- **Informational**: no cost. A quiet, dismissible note. When the rule has a range, the note asks "In range" or "Not in range". Example: "+2 dice for Osk's saving throw if Osk is within 10 m of you."
- **CTA**: a choice, often a resource spend. A note with buttons that deducts the resource on confirm. Example: "Spend 1 Spark to reroll?" Never forces.

The condition vocabulary is the one place system-specifics try to leak in, so it must be declarative and expressive enough without code. A system needing a condition outside it is the signal to extend the vocabulary as data, the main risk to the no-code promise.

Range is never computed in theater-of-mind play: the tool asks and a person confirms, unless the room has opt-in zones.

**Test outcomes.** After a test is declared the declarer is offered Passed, Failed or Skip. Recording it is optional. Rules that react to an outcome fire only when it is recorded. The GM can name a declared test, such as with the name an adventure gives a test the rulebook does not know; only the GM sees the name.

**Durations.** A duration such as "for 1 round" is shown as text. The player removes the effect by hand; there is no round counter.

## Goals

A definition may declare one goal kind: its name, the sheet block it belongs to, the pool and amount it pays, and for drawing one a die, goal tables and the card field that picks the table. A definition without it shows nothing about goals.

- A **pre-made** character (imported from a sheet) picks one option of the goal block. The pick locks. "Allow a new one" opens it again, also to fix a wrong tap. An achieved option cannot be picked again.
- A **self-made** character (typed in) rolls at the table and taps the number, or types the goal. One goal per session, changeable until achieved. It ends at the next session start.
- "Achieved" pays the reward into the pool in the same event, up to the pool maximum, so Undo takes back both. It needs the pool to exist on the character.
- The GM marks "Achieved" and allows a new goal. With no GM in the seat the owner does.
- Owner and GM see the goal; others only where the owner shares that part of the sheet. Where the block is kept from the GM, the GM sees only that there is a goal and whether it is achieved.
- A goal may not pay a GM pool. The importer takes goal tables only from chapters players may read, never from setting chapters.

## Visibility & projection

Per-player separate views are built from v1. Every fact carries a Scope.

- Scopes: GM only, owner only, revealed to named players, public.
- The GM view sees truth; player views see only what their character knows.
- A GM reveal flips one fact into a player's scope (optional; skipping keeps information spoken only). Revealing a prepared fact takes one tap. A fact may note which character it is meant for, which puts that player first. Facts have no tier. The GM can reword a fact at any time and can remove it only while nobody knows it. A revealed fact can be taken back from everyone who knows it; their phones drop it at the next sync. The journal names who got it. Undo of a reveal takes back the reveal and keeps the words. A fact made from an adventure passage opens at once for trimming. A player's phone marks the facts it has not shown yet.
- Players log damage they deal without ever seeing NPC totals; the GM sees the pool fill.

**Sharing defaults.** The character card is public. Its introduction can be set private by the owner. Everything else on a sheet is owner only until the owner shares it. New journal notes are "Only you" until shared, and a player can address a note to the GM alone. A GM reads the sheet, with two exceptions: of a block with options the GM receives the picked ones only, and a sheet profile can keep a whole block from the GM (`sheet.gm_hidden`). A pre-made character nobody has held yet can be previewed by any phone of its campaign: card, introduction, numbers, abilities, gear and pool maximums, never a background block, a condition or a sharing setting. A character still being entered is a draft that only the phone entering it can read.

**Choices.** Options on a sheet are picked on a Choices screen of their own. The sheet links to it and marks it while a choice is open. It lists what is picked. Others read the picked options only, so only the owner changes them: a GM cannot pick for a player who has no phone.

Claiming a character is trust-based by default, so a stand-in can play an absent player's character. A player who wants their secrets protected sets a PIN (6 digits or more). A character is held by one device at a time; claiming a held character asks first and requires the PIN if one is set.

Enforcement is **server-side, not UI-hiding**. The server computes each viewer's projection and sends only that. Raw events are never sent to clients. Each viewer has its own revision number, so gaps do not reveal hidden activity.

Leak prevention is a correctness property to test, including side channels:

- A change the viewer may not see sends that viewer nothing.
- Counts, totals, order and derived values (such as a colour computed from hidden numbers) are computed from the projection, never from the source state.
- Identifiers of hidden things are random and carry no order or time.
- An enemy dying must not reveal its pool total or vanish from a player's view beyond what the GM narrated.
- A player's damage log must not expose remaining totals.

**NPC down state.** When an NPC's pool is full, the GM view suggests "Down" and the GM confirms it. Players see nothing unless the GM reveals it.

## Roles and access

| Who | Proves it with | May do |
| --- | --- | --- |
| Admin | Instance password | Server, rulebooks, invite codes, deleting campaigns, resetting a GM password, and everything a campaign GM may do |
| Campaign GM | The campaign's GM password | Campaign management on any phone, the GM seat, adventure, setting books, rule variants, rulebook update for the campaign, pre-made character import, invite link, rename, free seats, reset PINs, delete characters |
| Player | The room code, usually inside the invite link | Join, hold one character in each campaign, make and edit it |

**Rulebook library.** Anyone who reaches the server may choose an imported rulebook, search it, read its rule pages and follow linked terms, with no sign-in, room code or campaign. A campaign can be started from a book's page. The library is read-only and shows the latest version of a book as imported: nothing a campaign changed, added or turned off, no setting books or variants of a campaign, and no uploaded file. GM-only and setting-chapter entries stay out until the reader accepts a warning, which lasts until the app is closed and has nothing to do with a campaign's warning.

**Creating a campaign.** The admin, or a person with a one-time invite code, gives a name, a rulebook and a GM password. The invite code arrives as a link that fills it in. The new campaign's page is a checklist that can be left and reopened.

**Management and the GM seat.** They are separate states. The password gives one phone the right to manage one campaign. From campaign management that phone may take the GM seat or leave it empty, so a table without a GM is managed by whoever has the password while that person plays. Holding the seat includes management. There is no GM PIN. Taking a seat that another phone holds asks first, then moves it. An admin needs no password to manage or to take the seat.

**Handover and recovery.** The old GM tells the new one the password. A manager or the admin can change it from campaign management. A change ends management and the GM seat on every other phone. A forgotten password is reset by the admin.

**Campaigns without a password.** A campaign made before GM passwords has none until the admin sets one. Until then seated phones, a seated GM included, keep what they had, only the admin manages the campaign, and nobody can newly take an empty GM seat. Setting the first password ends nothing.

**Several campaigns on a phone.** A phone remembers every campaign it joined and switches between them. Joining another campaign leaves the earlier seat intact. One campaign is in use at a time, and unsent changes are kept by campaign. Removing a campaign from the phone needs a connection: it frees the seat and ends management, while the character and its PIN stay. Using the app renews the sign-in.

**GM material without the GM seat.** A phone that manages the campaign, or one signed in as the admin, can open the adventure, its scenes and the rules with their GM-only entries from the campaign page, and edit those rules. A warning comes first, every time. The request states the accepted warning and names the campaign; without it, without the right or for another campaign, the server sends nothing GM-only. Changing, turning off or restoring a GM-only rule needs the same statement from anyone who does not hold the GM seat. GM-only here means any rule a player cannot read, so the entries of a closed setting chapter count too. Running a scene, declaring tests, making facts and everything else that changes the running session still needs the GM seat. The phone keeps none of this material, and leaving those screens ends the access. The play screens never show it.

## Running without a GM

A GM seat is optional: every feature a player uses works when no GM is connected, including for one player alone.

| Capability | With a GM seat | Without a GM seat |
| --- | --- | --- |
| Creating a campaign | Admin, or a person with an invite code | Same |
| Creating a session | GM or any member | Any member |
| Declaring tests | GM or player | Any player, for themselves, another character or the whole table |
| NPC state | GM holds the true pool; players see only their own hits | No pool; the party keeps a shared tally of damage dealt against a free-text label |
| Learned facts | GM reveals to chosen players | Players write notes, private or shared |
| Shared pools | GM and players | Party pools editable by any member; GM pools untracked |
| GM-only content | Served to the GM; a manager or the admin can open it behind a warning | Locked for players; a manager or the admin can open it behind a warning |

**Audience.** Every rule entry, entity definition and Asset carries an audience: player or GM only. The importer profile sets it per chapter. For Wrath & Glory the Gamemaster and Bestiary chapters are GM only, and the setting chapter is chosen per campaign. The server enforces audience the same way it enforces scope.

**Admin and GM-only content.** The admin imports and repairs content, so the admin can open GM-only parts, each time behind an explicit warning. An admin who plays can leave them for the GM. A campaign's managers have the same access to their campaign (see Roles and access).

**Journal.** Each session keeps a timeline of logged events plus notes, each note private or shared with the party.

**Empty GM seat.** A GM seat that nobody holds, because its holder left or handed it over, lets players run sessions and scenes as at a table without a GM. What the GM wrote stays theirs: players see the running scene and any scene they made, not the GM's other scenes, notes or damage totals.

**GM seat.** Whoever has the GM password fills the GM seat, at any time. From then on GM-held NPC pools apply to new entities; earlier party tallies stay as player records.

## Session runtime, sync & positioning

A session is an append-only event stream; all state derives from it (undo, resume).

- **Transport**: WebSocket per session for realtime; REST for CRUD and import. On reconnect the client gets a full snapshot of its projection.
- **Commands**: a client sends commands with a unique id, so a repeat is applied once. Pool changes are sent as differences ("Vigour +2"), not totals, so two devices cannot overwrite each other. A change beyond a bound is rejected and reported.
- **Pause/resume**: snapshot the stream and reload it next session. On resume the tool offers the system's start-of-session pool resets and a person confirms them.
- **Offline**: a disconnected phone shows its last projection. Changes to the player's own pools, own notes and own spends are queued and sent on reconnect. Conditions, party pools, declaring tests, reveals and GM actions need a connection. A GM's copy that the server has not confirmed for 12 hours is not shown until the phone connects again. A queued change that fails is shown with Retry and Discard. Reminders do not arrive while offline, and the screen says so.
- **Correction/undo**: every change to the record of play shows a line with Undo, except the deletion of a note, which cannot be taken back. The journal offers Undo for its lines of pools, conditions, tests, damage, sheet changes and enemies. The GM can undo any event of the current session, except another person's note, and gets a view of all tracked pools. Nothing from before the current session started can be undone.
- Events are named to a phone by an opaque id, never by their position in the log, so that a position counts no hidden work. A command to undo names that id, and the acknowledgement of a command lists the ids it made.
- **Reminders and locked phones**: an optional "Keep the screen on" setting, and reminders that arrived while the phone was asleep wait in a list. Push notifications are a possible later addition.

**Positioning** is opt-in per room, off by default. When enabled, lightweight zones (named regions, loose adjacency, one tap to set membership) resolve range-gated auras and remove the range question.

## Content model: accretive & Assets

- NPCs default to free text plus a pool that appears only when something takes damage.
- A looked-up rule that is only a stub gets a short summary and edges once, then it is permanent.
- The only front-loaded work is the rulebook import (per system) and character import (per campaign).

**Assets** are reusable definitions promoted from instances:

- Any instance (NPC, item, trap, room) promotes to a named Asset: confirm the name, set defaults, done.
- Promotion is retroactive: reach into a past session and save an instance as an Asset. It does not rewrite history.
- Instances snapshot their stats at time of use; editing an Asset later does not change past or active instances.

**Who edits what.** A player edits their own character: sheet, notes and reminders. The GM edits game and story content: rules, overrides, scenes and adventures. The admin can edit everything. With no GM seat, game content is edited by the admin or a campaign manager.

**Deletion.** The admin can permanently delete campaigns, characters, imported books, adventures and documents; a campaign manager can delete the characters, adventure and documents of that campaign. A user can delete their own notes. Deletion of campaigns, characters and notes removes the content from the event log too. The interface says "Delete" and "This cannot be undone" for what is lost, and "Remove" for what Undo brings back or what only leaves a list. Export is a later feature; backups cover moving an instance.

## Rulebook importer (Python sidecar)

A deterministic, profile-driven parser that turns a rulebook PDF into a reviewed system definition. A coded parser never invents a rule; its failure (mis-segment or drop) is visible and systematic.

**Implementation**: Python sidecar using PyMuPDF for text, layout and tables, with its machine-learning layout analysis switched off (`use_layout(False)`) and the version pinned. Called by the API over HTTP inside the deployment, behind a clean interface so the engine never depends on it.

**Deterministic signals**: a text layer (not scanned), PDF bookmarks where the file has them, heading fonts and sizes, capitalised game terms, self-defined format templates, an index and a keywords list. Bookmarks do not cover every section, so headings are also detected from fonts.

**Extracted at high confidence**: pools, conditions, skills and attributes, keyword vocabulary, weapon and armour tables, talent list, statblocks, and a section and term index.

**The rules graph**:

- Entries: heading, prose, page range. Identity does not depend on the title, because titles repeat.
- Edges: build the glossary from the index, then link mentions of known terms. Edge types (triggers, prerequisite, modifies) from phrase patterns, best effort.
- Summaries: first paragraph plus the book's quick reference sections, with lazy human polish.

**Per-book extraction profile** (configuration, not code) describes heading styles, column layout, statblock layout and term convention. Scanned or image-only PDFs are out of scope.

**Output** is a draft system definition with per-entry confidence, reviewed in the interface with bulk accept for high confidence, then seeded. A re-import after a parser or profile fix keeps manual edits.

**Page links and editions.** The instance keeps the uploaded PDF. At import it also builds a **player edition**: a copy with every GM-only page range removed and printed page numbers kept. A rule entry links to its page in the edition the viewer may open: the player edition for players, the full file for the GM and admin. Whole allowed chapters stay intact, so text that continues onto the next page can be read. A file that is entirely GM only has no player edition. Character sheet PDFs are never served.

## Character import (premade sheet PDF first, extensible)

A sheet is mostly references and numbers. Talents and wargear link by name to imported definitions, and the ability text printed on the sheet comes along. Trigger-rules are authored by hand, once per ability.

**v1 path**: a premade character PDF with a text layer and no form fields. A layout profile reads each labelled block by position: attributes, skills, weapons table, talents with their text, gear, pool maximums, the derived values it prints, and the character card fields including the portrait. The cover page fills the public card. The background, connections, secrets and objectives blocks import as owner only, so no other player sees a character's secrets, including whoever uploads the file; a GM can see them, within the limits under Sharing defaults. A sheet file is at most 50 MB.

**Built to extend** (pluggable importers behind one interface): later fillable PDF forms, a fast entry form with autocomplete from the archetype, and virtual tabletop exports.

**Accelerator**: start a character from its archetype, then apply differences.

**The one manual step**: resolving names that do not match, by fuzzy match and pick from list. The resolve screen shows item names only, never owner-only text.

## Distribution, admin and adventures

The project is open source and self-hosted: each group runs its own instance and imports the books it owns.

- **No publisher content in the repository.** No rulebook PDF, page text, extracted definition or screenshot is committed, no book prose or table text anywhere, and no names or wordings from published books are used in documentation, mockups or fixtures. Short names of game things are fine as data in a book profile. CI tests the importer on synthetic PDFs; tests on real pages run locally.
- **Interface language** is English. Imported rule text stays in the book's language.
- **Admin role.** The first admin is created with a one-time setup code printed to the server log. Importing and reviewing a system is an admin job done once per system. The admin can change the password, which signs out every other browser, list and revoke unused invite codes, and free a seat whose phone is lost. The character and its sheet stay; its PIN is deleted.
- **Adventure import.** A premade adventure imports through its own extraction profile into a GM-only scene graph: scenes and branches, their NPCs, the tests each scene calls for and page references. The GM activates a scene to put its NPCs on the roster; nothing reaches players unless the GM reveals it. The passages of a scene are reading text for the GM. They become facts only where the GM makes one from a passage; the import makes none. A setting book imports the same way into GM-only lookup entries linked from scenes. Free-text entry stays available for everything.
- **Rule overrides.** A campaign can turn a rule off, edit it, or apply a named variant imported from a short rules document. All three are one override layer on top of the system definition. Lookups show the campaign's version first and keep the original one tap away.
- **Stored text.** Text extracted from an owner's PDFs stays inside that instance, for search and summaries. Whoever reaches the instance can read it in the rulebook library.

**Second system.** The D&D System Reference Document 5.2.1 (CC-BY-4.0, with the required attribution) is the second system: a playable definition and a second extraction profile. A small invented d20 fragment exercises the engine from the first phase.

## Security

The instance may be reachable from the internet.

- No first-visitor admin: a one-time setup code is required.
- Campaigns are created by the admin, or by a person holding a one-time invite code from the admin. A code works for 7 days.
- Room codes have at least 6 unambiguous characters from a secure generator. Failed joins are rate limited. A phone receives a long random token for each campaign it joins, in an HttpOnly cookie.
- PINs, the admin password and GM passwords are hashed with argon2id and never logged. Admin and GM passwords have at least 10 characters. Failed attempts are counted per account with growing delays. For a GM password, a phone that entered it before is counted on its own, so that strangers cannot lock it out.
- A GM password gives nothing on another campaign. Every management route, uploads included, checks the right for the campaign it touches. Non-admins can upload PDFs here, so the size limits and the importer's isolation from the database apply to them too.
- GM-only content of a campaign reaches the GM seat, and others only through the accepted warning described under Roles and access. The GM-only entries of the imported book itself are also in the rulebook library, behind its own warning. That warning guards against spoilers and is no access control.
- The text of the imported books is public on an instance that is reachable from the internet, and search engines may index it. The owner accepted this. The library sends text and page numbers only, never an uploaded file, and reads no campaign data. Each of its routes allows 240 requests a minute for each client address.
- One seat can keep at most 500 notes, and a player can save at most 200 names.
- WebSocket connections check the Origin header; message size and rate are capped; tokens never appear in URLs.
- Proxies are trusted by explicit address only.
- **HTTPS is required** for installing the app, offline use and keeping the screen on, also on a local network. The documentation shows how to set it up.

## Interface and accessibility

The design system and mockups define the interface. Requirements:

- Colour coding with a shape and a word per role; colour never alone.
- Both themes are equal; follow the phone's setting with a per-device override.
- Works at 320px width and 200% text size; focused controls are never hidden; forced-colours mode keeps states visible.
- Targets at least 48px for anything used in play.
- Pools never move because a message arrives.
- Declaring a test takes two taps.
- The GM view is built for a laptop and works down to phone width. On a phone each enemy is one line, and its name opens the rest.

## Tech stack, hosting & repo

| Area | Choice | Notes |
| --- | --- | --- |
| Frontend | Vue 3 (Composition API), PWA | Per-player and GM views; phone-first; self-hosted fonts |
| Backend | Fastify 5.12.1 or later (TypeScript) | Event-sourced store; REST and WebSocket |
| Importer | Python sidecar | PyMuPDF, layout model off; HTTP inside the deployment; swappable |
| Database | PostgreSQL (JSONB) | Event log and system definitions |
| Realtime | WebSocket per session | |
| Table join | Invite link, QR or room code | Claim a character; optional PIN; GM password to manage a campaign; admin signs in with a password |
| Repo / CI | GitHub and GitHub Actions | Public repository, AGPL-3.0 |
| Deploy | Docker Compose | web, api, importer, postgres; behind a TLS reverse proxy or VPN |

Monorepo (pnpm workspaces): shared TypeScript types between frontend and backend; the importer as a separate service with a typed contract.

**Operations.** Database backup and restore are documented and tested. Migrations and definition-schema version checks run automatically on a new image.

## Friction zones to plan carefully

1. **Getting the trigger signal**: a reminder fires only if the tool knows the event happened. Declaring must be faster than not doing it.
2. **Interaction cost in combat**: every in-play tap must beat pencil and dice.
3. **Analog-digital drift and the hidden-stat trap**: harmless except at hidden NPC pools, which players cannot verify. Needs easy correction and a GM overview.
4. **Projection leaks**: server-enforced, side-channel-safe, tested per scope.
5. **Trigger-condition vocabulary**: the main risk to no code per system.
6. **Importer columns, tables and per-book profiles**.
7. **Sync, connectivity, offline**, including phones that sleep.
8. **Table join and identity**.
9. **Asset promotion semantics**.
10. **Exotic subsystems**: cover 90% as pools, conditions and triggers; model the rest loosely. Track and remind, never simulate.
11. **Scope creep**: anything that lets the game be played in the tool is out.

## Phased build order

The MVP is the coded importer, to remove the hardest risk first.

1. **Phase 0, foundations**: monorepo, CI, design system in code, Postgres, event store, system-definition schema.
2. **Phase 1 (MVP), rulebook importer**: sidecar, profile, draft, review interface, seeded data, player edition.
3. **Phase 2, runtime**: event stream, projections, join and claim, sharing, GM and player views, pause and resume, offline queue.
4. **Phase 3, character import and tracking**: premade sheet import, scenes, pools, conditions, damage.
5. **Phase 4, triggers and reminders**.
6. **Phase 5, lookup and accretion**: rules graph, stubs, Assets, overrides, journal, adventure and setting import, zones, deletion.
7. **Phase 6, agnostic validation and v1.0**: the second system made playable, solo and fresh-install tests, documentation, release.

GM-optional operation and the system-agnostic check run through every phase. The Implementation Plan lists every task.

## Out of scope

Dice rolling, automatic mechanics resolution, tactical grid maps, combat math, AI or machine-learning models, OCR of scanned PDFs.

**After v1.0:** a turn tracker (the group plays without strict turns, with one rule: whoever acted last cannot act again next turn), push notifications, campaign export.

## Change log

**2026-12-21.** Rulebook library.

- An imported rulebook can be searched and read without a campaign, by anyone who reaches the server. A library password and user accounts were rejected.

**2026-12-20.** Campaign setup and joining.

- One GM password for each campaign replaces the creator's right, handover codes and the GM PIN.
- A phone holds several campaigns.
- Managers can open GM material behind a warning, and GM-only rules now need it.

**2026-12-16.** After an end to end audit and owner decisions.

- A prepared fact is revealed in one tap and may be meant for a character. No tiers.
- Adventure passages are GM reading text; the GM makes facts from them.
- Options on a sheet are picked on a Choices screen, and the GM reads the picked ones only.
- Undo stops at the start of the current session.
- Added password change, invite list and revoke, and freeing a seat.

**2026-12-13.** After an audit of the four documents, research and owner decisions.

- Reminders go to the owner of the ability; spec and mockups had disagreed.
- Test outcomes are recorded optionally; the engine needed them and nothing captured them.
- Offline now queues own changes; the mockups had promised more than the spec.
- Added the player edition of a PDF, so a page link cannot open GM-only chapters.
- Added the public character card, sharing defaults, admin access to GM-only content, campaign creation rights, deletion, security, accessibility and operations sections, the down state, durations, and locked-phone handling.
- Importer: PyMuPDF with its layout model off (current versions load one by default), bookmarks as a signal, bulk accept, edits kept on re-import.
- Data model: pool role, mark and thresholds; card; seats and devices.
- SQLite dropped; HTTPS required; second system named (SRD 5.2.1).
- Examples from published books replaced with invented ones, because the repository is public.
