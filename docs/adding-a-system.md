# Add a system

A system is one game: its attributes, pools, tests, abilities and rules. It is stored as a system definition. There are two ways to add one:

- Install a definition file that you write. You need no book.
- Import a rulebook PDF with an extraction profile, then review the result.

## Install a definition file

Sign in at `/admin`, open `/admin/systems` (the **Try without a book** button on the start page is hidden once a rulebook is saved), then select **Install a definition file**. A file with the same `system.id` as an installed system becomes its next version. Running campaigns keep their version until you select **Update to the new version** on the campaign's admin page. A pool that the new version no longer names stays on each sheet that holds it, as a pool of that sheet. Its value can be changed, and it can be removed.

The bundled System Reference Document definition is built from the PDF, not edited by hand. Its choices are in [srd-5-2-1.yaml](../services/importer/bundled/srd-5-2-1.yaml). In `services/importer`, run `python -m hireling_importer.bundle <SRD_CC_v5.2.1.pdf>`.

A small complete example:

```json
{
  "system": { "id": "lantern", "name": "Lantern", "schemaVersion": "0" },
  "attributes": [{ "id": "grit", "label": "Grit" }],
  "skills": [{ "id": "climb", "label": "Climb", "attribute": "grit" }],
  "pools": [
    { "id": "wounds", "label": "Wounds", "scope": "entity", "role": "harm", "valueWord": "lost", "min": 0,
      "maxFrom": "sheet", "reset": "rest", "thresholds": [{ "above": 3, "label": "Badly hurt" }] },
    { "id": "luck", "label": "Luck", "scope": "party", "role": "party", "valueWord": "held", "min": 0,
      "max": 5, "reset": "session-start" }
  ],
  "conditions": [{ "id": "shaken", "label": "Shaken", "modifiers": [{ "target": "grit", "value": -1 }] }],
  "testCategories": [{ "id": "save", "label": "Save", "attribute": "grit", "outcomes": ["passed", "failed"] }],
  "keywords": [{ "id": "warden", "label": "WARDEN" }],
  "abilities": [
    { "id": "hold-fast", "label": "Hold Fast", "triggers": [
      { "event": { "test": "save", "on": "failed" }, "scope": { "kind": "self" },
        "condition": { "keyword": { "subject": "owner", "has": "warden" } },
        "type": "cta", "cost": { "pool": "luck", "amount": 1 }, "text": "Spend 1 Luck to try again?" }
    ] }
  ],
  "items": [],
  "entityTypes": [],
  "entities": [],
  "cardFields": [{ "id": "keywords", "label": "Keywords", "kind": "list" }],
  "ruleEntries": [
    { "id": "saves", "title": "Saves", "audience": "player", "summary": "Roll to resist a threat.", "edges": [] }
  ]
}
```

### Format

The exact schema is [definition.ts](../packages/shared/src/definition.ts). All lists are required, also when empty. Unknown fields are refused.

- An `id` is lower-case letters, digits and single hyphens. It is unique in its list and at most 80 characters.
- `system`: `id`, `name`, `schemaVersion` (always `"0"`), optional `attribution` (the licence notice of the content).
- `attributes`: `id`, `label`, optional `short`, `ruleEntry`.
- `skills`: `id`, `label`, `attribute`, optional `ruleEntry`.
- `pools`: `id`, `label`, `scope` (`entity`: each character; `party`: the table; `gm`: the GM), `role` (`harm`, `own`, `party`, `gm`), `valueWord`, `min`, `reset` (`none`, `session-start`, `rest`), and `max` or `"maxFrom": "sheet"`. Optional: `mark` (`slash`, `cross`), `start` (`full`, `empty`), `thresholds`, `ruleEntry`. A threshold has `above`, `label`, optional `ruleEntry`.
- `conditions`: `id`, `label`, optional `ruleEntry`, `modifiers`. A modifier has `target` (an attribute, skill or test) and `value`.
- `testCategories`: `id`, `label`, `outcomes` (`passed`, `failed`), optional `attribute`, `picksSkill`, `ruleEntry`.
- `keywords`: `id`, `label`, optional `ruleEntry`, `setting`.
- `abilities`: `id`, `label`, `triggers`, optional `text`, `ruleEntry`, `setting`.
- `items`: `id`, `label`, `traits` (keyword ids), optional `kind`, `stats` (text values), `ruleEntry`, `setting`.
- `entityTypes`: `id`, `label`, `attributes`, `pools` (both lists of ids).
- `entities`: `id`, `label`, `type` (an entity type), `audience` (`player`, `gm`), `keywords`, optional `attributes` (id to number), `pools` (id to `{ "max": n }`), `setting`. A player-audience entity with `"preset": true` is offered as a start for a new character, with its attributes, pool maximums and the abilities in `abilities` (ability ids).
- `cardFields`: `id`, `label`, `kind` (`text`, `list`, `image`, `intro`). These are the public fields of a character.
- `derived` (optional): numbers of a character sheet that follow from others: `id`, `label`, optional `formula`, `pool` and `ruleEntry`. A `formula` has `terms`, each `{ "attribute": id }`, `{ "skill": id }` or `{ "field": id }` (a card field, counted where it holds a number) with an optional `factor`, then optional `plus`, `"halve": true` (halves round up) and `min`. A character's printed or typed value wins over the formula. With `pool`, the value is the maximum of that pool.
- `ruleEntries`: `id`, `title`, `audience`, `summary`, `edges`, optional `text`, `parent`, `page`, `pageEnd`, `setting`. An edge has `type` (`reference`, `triggers`, `prerequisite`, `modifies`) and `to` (a rule, test or condition).

`setting: true` marks content of the setting chapter, which a campaign can close to players.

### Triggers

A trigger tells a player that an ability applies.

- `event`: `{ "test": id, "on": "declared" | "passed" | "failed" }`, or `{ "threshold": poolId }` (the pool value rises above one of its thresholds).
- `scope`: `{ "kind": "self" }`, `{ "kind": "party" }`, or `{ "kind": "ally-aura", "range": 10, "unit": "m" }`.
- `condition`: `null`, or one of `{ "all": [...] }`, `{ "any": [...] }`, `{ "not": ... }`, `{ "keyword": { "subject", "has" } }`, `{ "pool": { "subject", "id", "atLeast", "atMost" } }`, `{ "attribute": { ... } }`. The subject is `owner` (has the ability) or `actor` (makes the test).
- `type`: `informational`, or `cta` (offers an action). Only `cta` can have a `cost` (`pool`, `amount`).
- `text`: what the player reads.

A keyword condition reads the character's card field with the id `keywords`. Add that card field when you use keyword conditions.

A trigger and the formula of a derived value also have a text form. [The rules language](rules-language.md) describes it, and the checker that finds a trigger that can never fire.

### Limits

The file is at most 10 MB. Lists hold at most 1000 entries. `ruleEntries`, `entities`, `items`, `abilities` and `keywords` hold at most 20000. Names are at most 500 characters, texts 100000.

## Import a book

The importer reads only books that have a profile. The PDF needs a text layer; scanned pages do not work. To add a book, [write a profile](writing-a-profile.md) first.

1. Sign in at `/admin` and select **Add a rulebook**.
2. Choose the **Book profile** and the file (at most 150 MB), then **Upload and read**.
3. Review the entries. Check those marked for checking, and accept, edit or skip them.
4. Select **Finish**. The result is saved as a new version of the system.

An import writes no triggers. A player or the GM adds a trigger to an ability in the app.

Adventures, setting books, rule variants and character sheets have their own profiles. Import them from the admin pages of a campaign.
