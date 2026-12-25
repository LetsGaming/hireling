# The rules language

A text form for the two things a system definition can make the app do by itself: a trigger of an ability, and the
formula of a derived value. The language is a second way to write what `packages/shared/src/definition.ts` already
describes. It adds nothing to the engine. The session code in `apps/api/src/session/reminders.ts` and the formula
code in `packages/shared/src/derived.ts` do not know that it exists.

Code: `packages/shared/src/rules/`.

| Function | What it does |
|---|---|
| `parseRule`, `parseFormula` | Text to a trigger or a formula, or a fault with a name and a place. |
| `printRule`, `printFormula` | A trigger or a formula to its text. Parsing that text gives the same data back. |
| `compileRule`, `compileFormula` | Parses, then asks `validateDefinition` whether the definition has everything the text names. |
| `checkDefinition` | Finds rules that can never fire, costs nobody can pay, and two rules that spend one pool at one happening. |
| `evaluateRule`, `evaluateFormula` | A reference reading of one rule, with a count of steps. Tests compare it with the engine. |
| `draftRules` | Proposes rules for the text of an ability, or names what the text would need. |

## A trigger

```
on test saving-throw failed
for self
when owner pool spell-slots >= 1
ask "Spend 1 spell slot to reroll the saving throw?" cost 1 spell-slots
```

```
on threshold hit-points
for allies within 10 "m"
when all(owner has warden, not actor attribute might <= 2)
remind "Stay close."
```

## A formula

```
2*field tier + attribute toughness + 1 | halve | min 1
```

The terms are summed and the plain number added. `halve` halves with halves rounded up. `min` raises the result to
at least that number. There is no other rounding.

## Grammar

The grammar is the table `GRAMMAR` in `grammar.ts`. The parser accepts a text exactly when that table derives it,
because the parser does nothing but walk the table. Where the table offers several forms, the first that fits is taken.

```
rule      = "on" event "for" scope [ "when" predicate ] effect
event     = "test" ID ( "declared" | "passed" | "failed" )
          | "threshold" ID
scope     = "self" | "party" | "allies" "within" NUMBER STRING
predicate = "all" "(" predicate { "," predicate } ")"
          | "any" "(" predicate { "," predicate } ")"
          | "not" predicate
          | ( "owner" | "actor" ) "has" ID
          | [ "owner" | "actor" ] ( "pool" ID | "attribute" ID ) [ ">=" INTEGER ] [ "<=" INTEGER ]
effect    = "remind" STRING
          | "ask" STRING [ "cost" INTEGER ID ]

formula   = term { "+" term } [ "+" INTEGER ] [ "|" "halve" ] [ "|" "min" INTEGER ]
term      = [ INTEGER "*" ] ( "attribute" ID | "skill" ID | "field" ID )
```

- `ID` is an id as the definition writes it: lower-case letters, digits and single hyphens.
- `STRING` is a JSON string, and not an empty one.
- `NUMBER` after `within` is above 0. The `INTEGER` after `cost` is 1 or more.
- Line breaks and spaces only separate words.
- `owner` is the character who has the ability. `actor` is the character who makes the test or whose pool changed.
  A pool or attribute without either is the owner's.

## What the language cannot say, and why that is certain

Each point follows from the table alone, and `packages/shared/test/rules-total.test.ts` reads the table and asserts it.

1. **No rule names another rule.** Every id in a text names a test, a pool, a keyword, an attribute, a skill or a card
   field. No form takes the id of an ability or of a rule.
2. **No loop and no recursion between rules.** The only part of the grammar that leads back to itself is a condition
   inside a condition (`all`, `any`, `not`). That nesting is as deep as the text is long and no deeper. The only
   things that repeat are the parts of a condition and the terms of a sum.
3. **Two effects, at the end, once.** A rule ends in `remind` or in `ask`, and `ask` may name a cost. The grammar has
   27 words, and none of them rolls a die, changes a value or starts anything.
4. **A cost needs a question.** `cost` can only follow `ask`. The schema allows a cost on a trigger that only
   informs, the validator refuses it, and the printer refuses to write it (`UnprintableRuleError`).

It follows that reading a rule takes at most one step for the event, one for the scope and one for each part of the
condition, and that this is never more than the number of words in its text.

The text of a reminder is free. It may say "Add 1d4", as one existing trigger does. The app shows the text. It never
rolls.

## The checker

`checkDefinition` decides three things for the rules of a sound definition:

| Finding | Meaning |
|---|---|
| `never-fires` | No session can raise the reminder. |
| `unpayable` | No session can raise the reminder while its owner holds what it costs. |
| `double-spend` | One happening can raise two reminders for one owner, and both spend the same pool. |

It decides them against a written model of what a session can hold (top of `check.ts`):

- A score is absent, or 0 to 999, or what a ready-made start of the definition gives.
- A character has a pool of scope `entity`, or one it named itself (`own-...`), with a value of 0 to 999, or does not
  have it.
- A keyword is on a sheet only when the definition has a card field `keywords` of kind text or list, and the
  keyword's label has no space at either end and at most 120 characters.
- Any character may hold any ability, and may be the one who acts.
- A threshold is crossed from a value at or below it to one above it, so the one who acts holds a value at or below
  the threshold when the rule is read.

The method is exact for that model. For each value a rule reads, the checker tries one value from every stretch that no
bound in the rules tells apart, and absence. The cost grows with the power of the number of different values one rule
reads. `apps/api/test/rules-check.test.ts` compares the result with the real session code run on every state of small
generated definitions: 5,000 of them in a normal run, and 100,000 with `RULES_CASES=100000`, which takes about six
minutes.

Known gap of the model: a label longer than 120 characters whose lower-case form a shorter word also has. The checker
says such a keyword can never be written. No definition in the repository has one.

## Drafts

`draftRules` reads the sentences of an ability. A sentence becomes a rule only when its moment is a test of a whole
test category, made by the owner or by an ally. Any other sentence is given the names of the features it would need.
A draft is a proposal. Nothing in the app stores or uses one. `node scripts/rule-coverage.mjs` runs the drafter over
the stand-in core book and writes `docs/rule-coverage.md`.
