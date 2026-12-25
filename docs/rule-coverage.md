# Rule coverage of the stand-in core book

Made by `node scripts/rule-coverage.mjs`. Do not edit by hand.

The importer reads `fixtures/standin/core-book.pdf` with the profile `standin`. The drafter reads each ability sentence by
sentence. A sentence becomes a rule only when its moment is a test of a whole test category. Each rule is compiled
against the definition and all drafts are checked together. No draft is stored anywhere: this table is the only output.

## Totals

The book holds 102 abilities that were written by hand. The other 123 are generated filler: about
a dozen random sentences each, there for the size of the book and not for sense. Read the second column for what
a real book is like.

| | All abilities | Written by hand |
|---|---:|---:|
| Total | 225 | 102 |
| Drafted: at least one rule, all passing the checker | 5 | 5 |
| Refused: a draft the compiler or the checker refuses | 0 | 0 |
| No trigger: every sentence needs a missing feature | 216 | 93 |
| No rule in it: no sentence names a game term | 4 | 4 |

Rules drafted in all: 6.

## Missing features

An ability counts once for each feature that one of its sentences needs. An ability can need several, and a drafted
ability can still have other sentences that need one.

| Missing feature | All abilities | Written by hand |
|---|---:|---:|
| something that lasts for a time | 152 | 39 |
| a moment in the fiction that no test or pool marks | 156 | 33 |
| a test of one skill, not of a whole test category | 136 | 30 |
| a condition gained, held or lost | 111 | 22 |
| an effect that changes a pool | 116 | 20 |
| an action the player starts | 96 | 12 |
| a limit of once per scene, session or day | 40 | 11 |
| a rest | 8 | 8 |
| a standing state in the fiction | 5 | 5 |
| a game term the drafter cannot place | 7 | 4 |
| a pool changing in a way that is no threshold | 4 | 4 |
| a change to a derived value or a maximum | 4 | 4 |
| a spend from a pool of the party | 65 | 0 |
| a spend from the GM's pool | 59 | 0 |

## Every ability

| Ability | By hand | Result | Rules | Refused as | Missing features |
|---|---|---|---:|---|---|
| Second Wind | yes | no trigger | 0 |  | a limit of once per scene, session or day; an action the player starts; an effect that changes a pool |
| Sure Footing | yes | no trigger | 0 |  | a test of one skill, not of a whole test category; a moment in the fiction that no test or pool marks |
| Tide Sense | yes | no trigger | 0 |  | something that lasts for a time; a moment in the fiction that no test or pool marks; an effect that changes a pool |
| Thick Skin | yes | no trigger | 0 |  | a change to a derived value or a maximum; a rest; a moment in the fiction that no test or pool marks; an effect that changes a pool |
| Cool Head | yes | no trigger | 0 |  | a change to a derived value or a maximum; a test of one skill, not of a whole test category |
| Borrowed Luck | yes | drafted | 1 |  |  |
| Light Sleeper | yes | no trigger | 0 |  | a test of one skill, not of a whole test category; a condition gained, held or lost; a rest |
| Shoulder to Shoulder | yes | no trigger | 0 |  | a condition gained, held or lost; a standing state in the fiction |
| Wade Right In | yes | no trigger | 0 |  | a change to a derived value or a maximum; a condition gained, held or lost; an action the player starts; a moment in the fiction that no test or pool marks |
| Last Ditch Grip | yes | no trigger | 0 |  | a pool changing in a way that is no threshold; an action the player starts; a moment in the fiction that no test or pool marks; a limit of once per scene, session or day |
| Spare Fingers |  | no trigger | 0 |  | a moment in the fiction that no test or pool marks; an effect that changes a pool; something that lasts for a time; a test of one skill, not of a whole test category; a limit of once per scene, session or day; an action the player starts; a condition gained, held or lost |
| Broken Watch |  | no trigger | 0 |  | a moment in the fiction that no test or pool marks; a test of one skill, not of a whole test category; something that lasts for a time; a condition gained, held or lost |
| Slow Footing |  | no trigger | 0 |  | a condition gained, held or lost; something that lasts for a time; a spend from a pool of the party; a moment in the fiction that no test or pool marks; an effect that changes a pool; a test of one skill, not of a whole test category; an action the player starts |
| Lamplight Vow | yes | drafted | 1 |  |  |
| Trimmed Wick | yes | no trigger | 0 |  | a test of one skill, not of a whole test category |
| Standing Watch | yes | no trigger | 0 |  | a test of one skill, not of a whole test category; a moment in the fiction that no test or pool marks; a condition gained, held or lost |
| Ember Keeper | yes | no trigger | 0 |  | a pool changing in a way that is no threshold; a moment in the fiction that no test or pool marks; a limit of once per scene, session or day |
| Relight the Dark | yes | no trigger | 0 |  | an effect that changes a pool |
| Warding Stance | yes | no trigger | 0 |  | a change to a derived value or a maximum; a standing state in the fiction |
| Name the Night | yes | no trigger | 0 |  | a test of one skill, not of a whole test category; a moment in the fiction that no test or pool marks; an effect that changes a pool; a limit of once per scene, session or day |
| Causeway Voice | yes | no trigger | 0 |  | a condition gained, held or lost; something that lasts for a time; an action the player starts |
| Steady Flame | yes | no trigger | 0 |  | an action the player starts; a moment in the fiction that no test or pool marks |
| Last Lamp Standing | yes | drafted | 2 |  |  |
| Iron Patience |  | no trigger | 0 |  | an action the player starts; a moment in the fiction that no test or pool marks; an effect that changes a pool; a test of one skill, not of a whole test category |
| Old Breath |  | no trigger | 0 |  | an action the player starts; a limit of once per scene, session or day; a moment in the fiction that no test or pool marks; an effect that changes a pool; a condition gained, held or lost; something that lasts for a time; a spend from the GM's pool; a test of one skill, not of a whole test category; a spend from a pool of the party |
| Tallow Watch |  | no trigger | 0 |  | a test of one skill, not of a whole test category; something that lasts for a time; a moment in the fiction that no test or pool marks; an effect that changes a pool; a spend from a pool of the party; a spend from the GM's pool; an action the player starts |
| Slow Memory |  | no trigger | 0 |  | a moment in the fiction that no test or pool marks; an effect that changes a pool; a spend from a pool of the party; a condition gained, held or lost; an action the player starts; a test of one skill, not of a whole test category; a spend from the GM's pool |
| Black Breath |  | no trigger | 0 |  | a moment in the fiction that no test or pool marks; an effect that changes a pool; a test of one skill, not of a whole test category; a spend from the GM's pool; an action the player starts; something that lasts for a time; a condition gained, held or lost; a spend from a pool of the party |
| Punt Dancer | yes | no rule in it | 0 |  |  |
| Silent Oar | yes | no trigger | 0 |  | a moment in the fiction that no test or pool marks; a test of one skill, not of a whole test category |
| Read the Ripple | yes | no trigger | 0 |  | a test of one skill, not of a whole test category; an action the player starts |
| Sounding Hand | yes | no trigger | 0 |  | a condition gained, held or lost |
| Passenger Care | yes | no trigger | 0 |  | a pool changing in a way that is no threshold; a moment in the fiction that no test or pool marks; a game term the drafter cannot place |
| Hard Against Tide | yes | no trigger | 0 |  | a test of one skill, not of a whole test category; a moment in the fiction that no test or pool marks; an effect that changes a pool |
| Landfall Instinct | yes | no trigger | 0 |  | a condition gained, held or lost; a test of one skill, not of a whole test category; a moment in the fiction that no test or pool marks |
| Throw the Line | yes | no trigger | 0 |  | a condition gained, held or lost |
| Gaff and Drag | yes | no trigger | 0 |  | a condition gained, held or lost; something that lasts for a time; a moment in the fiction that no test or pool marks |
| Ferry Songs | yes | no trigger | 0 |  | a moment in the fiction that no test or pool marks; an effect that changes a pool |
| Broken Breath |  | no trigger | 0 |  | something that lasts for a time; a moment in the fiction that no test or pool marks; a spend from the GM's pool; an action the player starts; a spend from a pool of the party; an effect that changes a pool; a condition gained, held or lost; a test of one skill, not of a whole test category |
| Blind Watch |  | no trigger | 0 |  | a moment in the fiction that no test or pool marks; a test of one skill, not of a whole test category; an action the player starts; a condition gained, held or lost; an effect that changes a pool |
| Broken Luck |  | no trigger | 0 |  | a test of one skill, not of a whole test category; a moment in the fiction that no test or pool marks; a limit of once per scene, session or day; an effect that changes a pool |
| Drowned Ear |  | no trigger | 0 |  | a spend from the GM's pool; an action the player starts; a moment in the fiction that no test or pool marks; a condition gained, held or lost; something that lasts for a time; a spend from a pool of the party; an effect that changes a pool |
| Leaning Luck |  | no trigger | 0 |  | a spend from the GM's pool; an action the player starts; a condition gained, held or lost; something that lasts for a time; a moment in the fiction that no test or pool marks; an effect that changes a pool; a test of one skill, not of a whole test category; a spend from a pool of the party |
| Tarred Luck |  | no trigger | 0 |  | a test of one skill, not of a whole test category; a moment in the fiction that no test or pool marks; a spend from the GM's pool; an action the player starts |
| Pale Oath |  | no trigger | 0 |  | a spend from the GM's pool; an action the player starts; a condition gained, held or lost; a moment in the fiction that no test or pool marks; an effect that changes a pool; a test of one skill, not of a whole test category; something that lasts for a time; a spend from a pool of the party |
| Sickle Sweep | yes | no trigger | 0 |  | a pool changing in a way that is no threshold; a moment in the fiction that no test or pool marks |
| Reed Ghost | yes | no trigger | 0 |  | a standing state in the fiction; a test of one skill, not of a whole test category |
| Dry Ground Finder | yes | no trigger | 0 |  | a test of one skill, not of a whole test category; a rest |
| Bind the Sheaf | yes | no trigger | 0 |  | a limit of once per scene, session or day; an effect that changes a pool |
| Sharp Before Dawn | yes | no trigger | 0 |  | a rest; something that lasts for a time; a moment in the fiction that no test or pool marks |
| Flood Peal | yes | no trigger | 0 |  | an action the player starts; a game term the drafter cannot place |
| Iron Ears | yes | no trigger | 0 |  | a game term the drafter cannot place; a test of one skill, not of a whole test category |
| Muffled Clapper | yes | no rule in it | 0 |  |  |
| Toll of Warning | yes | no trigger | 0 |  | a test of one skill, not of a whole test category; a moment in the fiction that no test or pool marks; an effect that changes a pool |
| Break the Hush | yes | no trigger | 0 |  | a condition gained, held or lost; an action the player starts; an effect that changes a pool |
| Old Grip |  | no trigger | 0 |  | a test of one skill, not of a whole test category; a moment in the fiction that no test or pool marks; a condition gained, held or lost; a limit of once per scene, session or day; something that lasts for a time; a spend from a pool of the party; an effect that changes a pool |
| Black Knot |  | no trigger | 0 |  | a moment in the fiction that no test or pool marks; an effect that changes a pool; a test of one skill, not of a whole test category; something that lasts for a time; a condition gained, held or lost |
| Crooked Temper |  | no trigger | 0 |  | a moment in the fiction that no test or pool marks; an effect that changes a pool; a test of one skill, not of a whole test category; a spend from the GM's pool; an action the player starts; a condition gained, held or lost |
| Old Luck |  | no trigger | 0 |  | a test of one skill, not of a whole test category; a condition gained, held or lost; something that lasts for a time; a moment in the fiction that no test or pool marks; a spend from the GM's pool; an action the player starts; an effect that changes a pool |
| Fair Weight | yes | no trigger | 0 |  | a test of one skill, not of a whole test category |
| Ledger Memory | yes | no trigger | 0 |  | a test of one skill, not of a whole test category; a moment in the fiction that no test or pool marks |
| Salt Circle | yes | no trigger | 0 |  | an action the player starts; something that lasts for a time |
| Open Purse | yes | no trigger | 0 |  | a limit of once per scene, session or day |
| Debt of Honour | yes | no trigger | 0 |  | a moment in the fiction that no test or pool marks; a limit of once per scene, session or day |
| Rendered Stock | yes | no rule in it | 0 |  |  |
| Scented Tallow | yes | no trigger | 0 |  | a rest; a limit of once per scene, session or day; an effect that changes a pool |
| Flash of Fat | yes | no trigger | 0 |  | a test of one skill, not of a whole test category; an action the player starts; a condition gained, held or lost; a moment in the fiction that no test or pool marks |
| Wax and Seal | yes | no trigger | 0 |  | a limit of once per scene, session or day; an effect that changes a pool |
| Haggler of Last Resort | yes | no trigger | 0 |  | a moment in the fiction that no test or pool marks; something that lasts for a time |
| Crooked Fingers |  | no trigger | 0 |  | a moment in the fiction that no test or pool marks; a condition gained, held or lost; a spend from a pool of the party; a spend from the GM's pool; an action the player starts; a test of one skill, not of a whole test category; an effect that changes a pool; something that lasts for a time |
| Upper Balance |  | no trigger | 0 |  | a spend from a pool of the party; a moment in the fiction that no test or pool marks; a condition gained, held or lost; an effect that changes a pool; a test of one skill, not of a whole test category; a spend from the GM's pool; an action the player starts; a game term the drafter cannot place |
| Mended Stride |  | no trigger | 0 |  | a moment in the fiction that no test or pool marks; a test of one skill, not of a whole test category; an action the player starts; a condition gained, held or lost; a spend from a pool of the party; something that lasts for a time; a game term the drafter cannot place; a spend from the GM's pool |
| Last Footing |  | no trigger | 0 |  | a test of one skill, not of a whole test category; a moment in the fiction that no test or pool marks; a spend from the GM's pool; an action the player starts; an effect that changes a pool; a game term the drafter cannot place; a spend from a pool of the party |
| Tarred Temper |  | no trigger | 0 |  | a moment in the fiction that no test or pool marks; an effect that changes a pool; a spend from the GM's pool; an action the player starts; a test of one skill, not of a whole test category; a spend from a pool of the party |
| Mud Reader | yes | no trigger | 0 |  | a test of one skill, not of a whole test category |
| Eel Slip | yes | no trigger | 0 |  | a condition gained, held or lost; a moment in the fiction that no test or pool marks |
| Cold Blooded | yes | no trigger | 0 |  | a game term the drafter cannot place; a condition gained, held or lost |
| Fog Walker | yes | no trigger | 0 |  | a condition gained, held or lost; a test of one skill, not of a whole test category |
| Bitter Draught | yes | no trigger | 0 |  | a rest; something that lasts for a time |
| Heron Patience | yes | no trigger | 0 |  | a test of one skill, not of a whole test category; a moment in the fiction that no test or pool marks |
| Marsh Whisper | yes | no trigger | 0 |  | an effect that changes a pool |
| Dread Acquaintance | yes | drafted | 1 |  |  |
| Drowned Breath | yes | no trigger | 0 |  | something that lasts for a time; an action the player starts |
| Friend of the Deep | yes | no trigger | 0 |  | a limit of once per scene, session or day |
| Tallow Oath |  | no trigger | 0 |  | a condition gained, held or lost; a moment in the fiction that no test or pool marks; a test of one skill, not of a whole test category; something that lasts for a time; an effect that changes a pool; a spend from the GM's pool; an action the player starts; a spend from a pool of the party |
| Old Patience |  | no trigger | 0 |  | a condition gained, held or lost; something that lasts for a time; a test of one skill, not of a whole test category; a moment in the fiction that no test or pool marks; a spend from a pool of the party; an effect that changes a pool |
| Hollow Reckoning |  | no trigger | 0 |  | a test of one skill, not of a whole test category; a moment in the fiction that no test or pool marks; a condition gained, held or lost; a spend from a pool of the party; an effect that changes a pool; a limit of once per scene, session or day; something that lasts for a time; a spend from the GM's pool; an action the player starts |
| Crooked Habit |  | no trigger | 0 |  | a spend from a pool of the party; a moment in the fiction that no test or pool marks; a limit of once per scene, session or day; a spend from the GM's pool; an action the player starts; an effect that changes a pool; a test of one skill, not of a whole test category; a condition gained, held or lost; something that lasts for a time |
| Hollow Breath |  | no trigger | 0 |  | a test of one skill, not of a whole test category; a moment in the fiction that no test or pool marks; a condition gained, held or lost; a spend from a pool of the party; an effect that changes a pool |
| Low Call |  | no trigger | 0 |  | a moment in the fiction that no test or pool marks; a condition gained, held or lost; a spend from a pool of the party; an effect that changes a pool; something that lasts for a time; a test of one skill, not of a whole test category |
| Bell of the Black Lamp |  | no trigger | 0 |  | a test of one skill, not of a whole test category; something that lasts for a time; a moment in the fiction that no test or pool marks; a limit of once per scene, session or day |
| Ward against the Quiet Channel |  | no trigger | 0 |  | something that lasts for a time; a limit of once per scene, session or day; a test of one skill, not of a whole test category; an action the player starts; a condition gained, held or lost; a spend from a pool of the party; a moment in the fiction that no test or pool marks; an effect that changes a pool |
| Light on the Low Wick |  | no trigger | 0 |  | a condition gained, held or lost; something that lasts for a time; a moment in the fiction that no test or pool marks; a test of one skill, not of a whole test category; an effect that changes a pool |
| Light on the Old Channel |  | no trigger | 0 |  | a test of one skill, not of a whole test category; something that lasts for a time; a moment in the fiction that no test or pool marks; an action the player starts; a spend from the GM's pool; an effect that changes a pool; a condition gained, held or lost |
| Flame of the Salt Lamp |  | no trigger | 0 |  | something that lasts for a time; a moment in the fiction that no test or pool marks; an effect that changes a pool; a spend from a pool of the party; a condition gained, held or lost; an action the player starts; a limit of once per scene, session or day |
| Ward against the Salt Wick |  | no trigger | 0 |  | a test of one skill, not of a whole test category; something that lasts for a time; a moment in the fiction that no test or pool marks |
| Salt of the Cold Reed |  | no trigger | 0 |  | a condition gained, held or lost; something that lasts for a time; a moment in the fiction that no test or pool marks; a test of one skill, not of a whole test category; a spend from the GM's pool; an action the player starts |
| Ward against the Long Bell |  | no trigger | 0 |  | something that lasts for a time; a moment in the fiction that no test or pool marks; an effect that changes a pool; a test of one skill, not of a whole test category; a condition gained, held or lost; a spend from a pool of the party |
| Tide of the Cold Wick |  | no trigger | 0 |  | something that lasts for a time; a moment in the fiction that no test or pool marks; an action the player starts; an effect that changes a pool; a test of one skill, not of a whole test category; a spend from a pool of the party |
| Ward against the Broken Causeway |  | no trigger | 0 |  | something that lasts for a time; an action the player starts; a condition gained, held or lost; a moment in the fiction that no test or pool marks; an effect that changes a pool; a limit of once per scene, session or day |
| Bell of the Grey Channel |  | no trigger | 0 |  | a spend from the GM's pool; something that lasts for a time; an action the player starts; a moment in the fiction that no test or pool marks; a spend from a pool of the party; a test of one skill, not of a whole test category; a condition gained, held or lost |
| Vigil of the Salt Ferry |  | no trigger | 0 |  | something that lasts for a time; a moment in the fiction that no test or pool marks; an effect that changes a pool; a test of one skill, not of a whole test category; a spend from a pool of the party |
| Tide of the Drowned Bell |  | no trigger | 0 |  | something that lasts for a time; a moment in the fiction that no test or pool marks; an effect that changes a pool; a test of one skill, not of a whole test category; a condition gained, held or lost |
| Hush of the Cold Lamp |  | no trigger | 0 |  | something that lasts for a time; a moment in the fiction that no test or pool marks; a test of one skill, not of a whole test category; a condition gained, held or lost; an action the player starts |
| Ember of the Drowned Lamp |  | no trigger | 0 |  | a spend from a pool of the party; something that lasts for a time; a moment in the fiction that no test or pool marks; a condition gained, held or lost |
| Ward of the Wick | yes | no trigger | 0 |  | something that lasts for a time |
| Quiet Light | yes | no trigger | 0 |  | something that lasts for a time |
| Steadfast Wick | yes | no trigger | 0 |  | something that lasts for a time |
| Sheltering Glow | yes | no trigger | 0 |  | something that lasts for a time |
| Wicks Long Watch | yes | no trigger | 0 |  | something that lasts for a time; an action the player starts; a moment in the fiction that no test or pool marks |
| Snuffed and Kept | yes | no trigger | 0 |  | something that lasts for a time; a test of one skill, not of a whole test category; a standing state in the fiction |
| Ward against the Black Reed |  | no trigger | 0 |  | something that lasts for a time; a moment in the fiction that no test or pool marks; an effect that changes a pool; a condition gained, held or lost; a spend from a pool of the party; an action the player starts; a test of one skill, not of a whole test category; a spend from the GM's pool |
| Light on the Salt Reed |  | no trigger | 0 |  | something that lasts for a time; a spend from the GM's pool; an action the player starts; an effect that changes a pool; a condition gained, held or lost; a moment in the fiction that no test or pool marks |
| Light on the Drowned Tide |  | no trigger | 0 |  | a condition gained, held or lost; something that lasts for a time; a moment in the fiction that no test or pool marks; an effect that changes a pool; a test of one skill, not of a whole test category |
| Light on the Old Ferry |  | no trigger | 0 |  | something that lasts for a time; a condition gained, held or lost; a moment in the fiction that no test or pool marks; a spend from the GM's pool; an action the player starts; a test of one skill, not of a whole test category; a spend from a pool of the party; an effect that changes a pool |
| Ward against the Salt Beacon |  | no trigger | 0 |  | a test of one skill, not of a whole test category; something that lasts for a time; a moment in the fiction that no test or pool marks; a condition gained, held or lost; a spend from the GM's pool; an action the player starts |
| Light on the Hollow Wick |  | no trigger | 0 |  | a spend from the GM's pool; something that lasts for a time; an action the player starts; a test of one skill, not of a whole test category; a moment in the fiction that no test or pool marks; an effect that changes a pool; a spend from a pool of the party |
| Wick of the Broken Wick |  | no trigger | 0 |  | something that lasts for a time; a limit of once per scene, session or day; a spend from the GM's pool; an action the player starts; a condition gained, held or lost; a moment in the fiction that no test or pool marks; a test of one skill, not of a whole test category |
| Flame of the Old Channel |  | no trigger | 0 |  | something that lasts for a time; a test of one skill, not of a whole test category; a moment in the fiction that no test or pool marks; an action the player starts |
| Ember of the Salt Wick |  | no trigger | 0 |  | something that lasts for a time; a moment in the fiction that no test or pool marks; a condition gained, held or lost; an effect that changes a pool; a spend from a pool of the party |
| Vigil of the Black Channel |  | no trigger | 0 |  | a condition gained, held or lost; something that lasts for a time; a moment in the fiction that no test or pool marks; a spend from a pool of the party; an effect that changes a pool; a test of one skill, not of a whole test category |
| Ember of the Black Channel |  | no trigger | 0 |  | something that lasts for a time; a moment in the fiction that no test or pool marks; an effect that changes a pool; a test of one skill, not of a whole test category; a condition gained, held or lost; an action the player starts |
| Wick of the Drowned Wick |  | no trigger | 0 |  | something that lasts for a time; a moment in the fiction that no test or pool marks; an effect that changes a pool; a condition gained, held or lost; a test of one skill, not of a whole test category; an action the player starts |
| Salt of the Low Bell |  | no trigger | 0 |  | something that lasts for a time; a moment in the fiction that no test or pool marks; an effect that changes a pool; a spend from the GM's pool; an action the player starts; a test of one skill, not of a whole test category; a spend from a pool of the party |
| Hush of the Long Ferry |  | no trigger | 0 |  | a spend from the GM's pool; something that lasts for a time; an action the player starts; a moment in the fiction that no test or pool marks; an effect that changes a pool; a spend from a pool of the party; a test of one skill, not of a whole test category; a condition gained, held or lost |
| Salt of the Tarred Bell |  | no trigger | 0 |  | a spend from the GM's pool; something that lasts for a time; an action the player starts; a moment in the fiction that no test or pool marks; an effect that changes a pool; a test of one skill, not of a whole test category; a spend from a pool of the party; a condition gained, held or lost |
| Far Flame | yes | no trigger | 0 |  | something that lasts for a time; an effect that changes a pool |
| Spitting Tallow | yes | no trigger | 0 |  | a condition gained, held or lost; something that lasts for a time |
| Sudden Glare | yes | no trigger | 0 |  | a condition gained, held or lost; something that lasts for a time |
| Kindred Spark | yes | no trigger | 0 |  | something that lasts for a time |
| Warming Hearth | yes | no trigger | 0 |  | a condition gained, held or lost; a rest; something that lasts for a time; an effect that changes a pool |
| Burning Boundary | yes | no trigger | 0 |  | something that lasts for a time; a condition gained, held or lost |
| Salt of the Cold Causeway |  | no trigger | 0 |  | a test of one skill, not of a whole test category; something that lasts for a time; a moment in the fiction that no test or pool marks; an effect that changes a pool; an action the player starts |
| Hush of the Hollow Bell |  | no trigger | 0 |  | something that lasts for a time; a moment in the fiction that no test or pool marks; an effect that changes a pool; a test of one skill, not of a whole test category; a spend from a pool of the party; a spend from the GM's pool; an action the player starts |
| Salt of the Black Marsh |  | no trigger | 0 |  | something that lasts for a time; a moment in the fiction that no test or pool marks; an effect that changes a pool; a limit of once per scene, session or day; a spend from the GM's pool; an action the player starts; a test of one skill, not of a whole test category |
| Vigil of the Black Bell |  | no trigger | 0 |  | a spend from the GM's pool; something that lasts for a time; an action the player starts; a test of one skill, not of a whole test category; a moment in the fiction that no test or pool marks; a spend from a pool of the party; an effect that changes a pool |
| Bell of the Long Marsh |  | no trigger | 0 |  | something that lasts for a time; a moment in the fiction that no test or pool marks; an action the player starts; a spend from a pool of the party; a limit of once per scene, session or day; a condition gained, held or lost; a test of one skill, not of a whole test category |
| Vigil of the Grey Reed |  | no trigger | 0 |  | a test of one skill, not of a whole test category; something that lasts for a time; a moment in the fiction that no test or pool marks; an effect that changes a pool; an action the player starts |
| Tide of the Tarred Wick |  | no trigger | 0 |  | a test of one skill, not of a whole test category; something that lasts for a time; a moment in the fiction that no test or pool marks; an effect that changes a pool |
| Light on the Black Tide |  | no trigger | 0 |  | something that lasts for a time; a condition gained, held or lost; a moment in the fiction that no test or pool marks; a limit of once per scene, session or day; an effect that changes a pool; a test of one skill, not of a whole test category |
| Vigil of the Low Lamp |  | no trigger | 0 |  | something that lasts for a time; a moment in the fiction that no test or pool marks; an effect that changes a pool; an action the player starts; a condition gained, held or lost; a test of one skill, not of a whole test category; a spend from a pool of the party |
| Bell of the Black Ferry |  | no trigger | 0 |  | something that lasts for a time; a moment in the fiction that no test or pool marks; a spend from the GM's pool; an action the player starts; an effect that changes a pool; a condition gained, held or lost; a spend from a pool of the party |
| Light on the Cold Wick |  | no trigger | 0 |  | something that lasts for a time; a moment in the fiction that no test or pool marks; a test of one skill, not of a whole test category; an effect that changes a pool |
| Flame of the Broken Causeway |  | no trigger | 0 |  | a condition gained, held or lost; something that lasts for a time; a moment in the fiction that no test or pool marks; a test of one skill, not of a whole test category |
| Wick of the Hollow Channel |  | no trigger | 0 |  | something that lasts for a time; a condition gained, held or lost; a moment in the fiction that no test or pool marks; a spend from a pool of the party; a test of one skill, not of a whole test category |
| Ember of the Black Lamp |  | no trigger | 0 |  | something that lasts for a time; a test of one skill, not of a whole test category; a moment in the fiction that no test or pool marks; an action the player starts; an effect that changes a pool; a condition gained, held or lost |
| Tide of the Cold Causeway |  | no trigger | 0 |  | a spend from the GM's pool; something that lasts for a time; an action the player starts; a moment in the fiction that no test or pool marks; an effect that changes a pool; a spend from a pool of the party |
| Tide of the Old Reed |  | no trigger | 0 |  | a spend from the GM's pool; something that lasts for a time; an action the player starts; a condition gained, held or lost; a moment in the fiction that no test or pool marks; a test of one skill, not of a whole test category; an effect that changes a pool |
| Clear Peal | yes | no trigger | 0 |  | something that lasts for a time |
| Steadying Toll | yes | no trigger | 0 |  | something that lasts for a time; a condition gained, held or lost; an effect that changes a pool |
| Tongueless Bell | yes | no trigger | 0 |  | something that lasts for a time; a test of one skill, not of a whole test category |
| Answering Echo | yes | no trigger | 0 |  | something that lasts for a time |
| Shattering Knell | yes | no trigger | 0 |  | something that lasts for a time; an effect that changes a pool |
| Borrowed Voice | yes | no trigger | 0 |  | something that lasts for a time |
| Ward against the Low Channel |  | no trigger | 0 |  | a test of one skill, not of a whole test category; something that lasts for a time; a moment in the fiction that no test or pool marks; an effect that changes a pool |
| Tide of the Tarred Tide |  | no trigger | 0 |  | a test of one skill, not of a whole test category; something that lasts for a time; a moment in the fiction that no test or pool marks; a spend from a pool of the party; an effect that changes a pool; a limit of once per scene, session or day; a condition gained, held or lost |
| Light on the Black Marsh |  | no trigger | 0 |  | something that lasts for a time; a condition gained, held or lost; a moment in the fiction that no test or pool marks; a limit of once per scene, session or day; an effect that changes a pool; a spend from a pool of the party; a test of one skill, not of a whole test category |
| Bell of the Salt Ferry |  | no trigger | 0 |  | a test of one skill, not of a whole test category; something that lasts for a time; a moment in the fiction that no test or pool marks; an action the player starts; a spend from the GM's pool; an effect that changes a pool; a spend from a pool of the party |
| Salt of the Broken Wick |  | no trigger | 0 |  | something that lasts for a time; a moment in the fiction that no test or pool marks; an effect that changes a pool; a condition gained, held or lost; a test of one skill, not of a whole test category; a spend from the GM's pool; an action the player starts |
| Ward against the Quiet Causeway |  | no trigger | 0 |  | a test of one skill, not of a whole test category; something that lasts for a time; a condition gained, held or lost; a moment in the fiction that no test or pool marks; a spend from a pool of the party |
| Vigil of the Hollow Causeway |  | no trigger | 0 |  | something that lasts for a time; a moment in the fiction that no test or pool marks; an effect that changes a pool; a condition gained, held or lost; a spend from a pool of the party; a test of one skill, not of a whole test category |
| Light on the Quiet Wick |  | no trigger | 0 |  | something that lasts for a time; a moment in the fiction that no test or pool marks; an effect that changes a pool; a spend from the GM's pool; an action the player starts; a condition gained, held or lost; a spend from a pool of the party |
| Vigil of the Grey Tide |  | no trigger | 0 |  | something that lasts for a time; an action the player starts; a moment in the fiction that no test or pool marks; a test of one skill, not of a whole test category; an effect that changes a pool; a spend from a pool of the party |
| Hush of the Salt Ferry |  | no trigger | 0 |  | something that lasts for a time; a test of one skill, not of a whole test category; a moment in the fiction that no test or pool marks; an effect that changes a pool; a spend from a pool of the party |
| Flame of the Salt Bell |  | no trigger | 0 |  | a spend from a pool of the party; something that lasts for a time; a moment in the fiction that no test or pool marks; a condition gained, held or lost; an effect that changes a pool; a test of one skill, not of a whole test category |
| Salt of the Hollow Beacon |  | no trigger | 0 |  | something that lasts for a time; a moment in the fiction that no test or pool marks; a spend from a pool of the party; a test of one skill, not of a whole test category; a spend from the GM's pool; an action the player starts |
| Ward against the Tarred Tide |  | no trigger | 0 |  | a spend from the GM's pool; something that lasts for a time; an action the player starts; a condition gained, held or lost; a moment in the fiction that no test or pool marks; a test of one skill, not of a whole test category |
| Hush of the Grey Reed |  | no trigger | 0 |  | something that lasts for a time; a moment in the fiction that no test or pool marks; an effect that changes a pool; a test of one skill, not of a whole test category; a spend from a pool of the party; a condition gained, held or lost; a limit of once per scene, session or day |
| Tide of the Grey Beacon |  | no trigger | 0 |  | a test of one skill, not of a whole test category; something that lasts for a time; a moment in the fiction that no test or pool marks; an effect that changes a pool; an action the player starts; a condition gained, held or lost |
| Vigil of the Cold Marsh |  | no trigger | 0 |  | something that lasts for a time; a moment in the fiction that no test or pool marks; a spend from a pool of the party; a test of one skill, not of a whole test category |
| Salt Ring | yes | no trigger | 0 |  | something that lasts for a time |
| Cleansing Brine | yes | no trigger | 0 |  | something that lasts for a time; an effect that changes a pool |
| Binding Crust | yes | no trigger | 0 |  | a condition gained, held or lost; something that lasts for a time |
| Preserving Sleep | yes | no trigger | 0 |  | something that lasts for a time |
| Honest Tongue | yes | no trigger | 0 |  | something that lasts for a time |
| Bitter Edge | yes | no trigger | 0 |  | something that lasts for a time |
| Vigil of the Drowned Tide |  | no trigger | 0 |  | something that lasts for a time; a moment in the fiction that no test or pool marks; an effect that changes a pool; a condition gained, held or lost; a spend from a pool of the party |
| Ember of the Salt Ferry |  | no trigger | 0 |  | something that lasts for a time; an action the player starts; a moment in the fiction that no test or pool marks; an effect that changes a pool; a condition gained, held or lost; a spend from the GM's pool |
| Ward against the Hollow Reed |  | no trigger | 0 |  | a spend from a pool of the party; something that lasts for a time; a moment in the fiction that no test or pool marks; a test of one skill, not of a whole test category; a condition gained, held or lost; an action the player starts |
| Ember of the Grey Causeway |  | no trigger | 0 |  | something that lasts for a time; a moment in the fiction that no test or pool marks; a spend from the GM's pool; an action the player starts; a test of one skill, not of a whole test category; a condition gained, held or lost |
| Tide of the Cold Marsh |  | no trigger | 0 |  | something that lasts for a time; a moment in the fiction that no test or pool marks; a test of one skill, not of a whole test category; an effect that changes a pool |
| Ward against the Long Causeway |  | no trigger | 0 |  | something that lasts for a time; an action the player starts; a condition gained, held or lost; a moment in the fiction that no test or pool marks; a spend from the GM's pool; an effect that changes a pool; a test of one skill, not of a whole test category |
| Ember of the Old Tide |  | no trigger | 0 |  | a test of one skill, not of a whole test category; something that lasts for a time; a moment in the fiction that no test or pool marks; an action the player starts; a spend from a pool of the party; a condition gained, held or lost |
| Ember of the Black Ferry |  | no trigger | 0 |  | a condition gained, held or lost; something that lasts for a time; an action the player starts; a moment in the fiction that no test or pool marks; a spend from a pool of the party; an effect that changes a pool; a test of one skill, not of a whole test category |
| Tide of the Quiet Marsh |  | no trigger | 0 |  | a condition gained, held or lost; something that lasts for a time; a moment in the fiction that no test or pool marks; an action the player starts; a test of one skill, not of a whole test category |
| Tide of the Long Bell |  | no trigger | 0 |  | a spend from a pool of the party; something that lasts for a time; a moment in the fiction that no test or pool marks; an action the player starts; a condition gained, held or lost; an effect that changes a pool; a spend from the GM's pool |
| Ember of the Broken Reed |  | no trigger | 0 |  | something that lasts for a time; a limit of once per scene, session or day; a moment in the fiction that no test or pool marks; a test of one skill, not of a whole test category; a spend from the GM's pool; an action the player starts |
| Light on the Hollow Marsh |  | no trigger | 0 |  | something that lasts for a time; a moment in the fiction that no test or pool marks; an effect that changes a pool; a limit of once per scene, session or day; a condition gained, held or lost; a spend from the GM's pool; an action the player starts |
| Hush of the Quiet Lamp |  | no trigger | 0 |  | something that lasts for a time; a spend from the GM's pool; an action the player starts; a moment in the fiction that no test or pool marks; a condition gained, held or lost; a test of one skill, not of a whole test category; an effect that changes a pool |
| Hush of the Old Wick |  | no trigger | 0 |  | something that lasts for a time; a moment in the fiction that no test or pool marks; an effect that changes a pool; a condition gained, held or lost; a spend from the GM's pool; an action the player starts; a test of one skill, not of a whole test category |
| Salt of the Old Reed |  | no trigger | 0 |  | a condition gained, held or lost; something that lasts for a time; a spend from the GM's pool; an action the player starts; a moment in the fiction that no test or pool marks; an effect that changes a pool; a test of one skill, not of a whole test category |
| Slack Water | yes | no trigger | 0 |  | something that lasts for a time; a test of one skill, not of a whole test category |
| Causeway of Shallows | yes | no trigger | 0 |  | something that lasts for a time |
| Drawn Breath | yes | no trigger | 0 |  | something that lasts for a time |
| Rolling Murk | yes | no trigger | 0 |  | something that lasts for a time; a test of one skill, not of a whole test category |
| Ebb of Sorrows | yes | no trigger | 0 |  | something that lasts for a time; an effect that changes a pool |
| Surging Wash | yes | no trigger | 0 |  | something that lasts for a time; a condition gained, held or lost |
| Wick of the Hollow Wick |  | no trigger | 0 |  | something that lasts for a time; a moment in the fiction that no test or pool marks; an effect that changes a pool; a test of one skill, not of a whole test category; a spend from the GM's pool; an action the player starts |
| Salt of the Hollow Wick |  | no trigger | 0 |  | something that lasts for a time; a test of one skill, not of a whole test category; a moment in the fiction that no test or pool marks; an effect that changes a pool; a condition gained, held or lost |
| Flame of the Drowned Bell |  | no trigger | 0 |  | a condition gained, held or lost; something that lasts for a time; a moment in the fiction that no test or pool marks; a test of one skill, not of a whole test category; a spend from a pool of the party |
| Wick of the Drowned Ferry |  | no trigger | 0 |  | something that lasts for a time; a moment in the fiction that no test or pool marks; a spend from the GM's pool; an action the player starts; a limit of once per scene, session or day; a test of one skill, not of a whole test category; a condition gained, held or lost; an effect that changes a pool |
| Ember of the Broken Lamp |  | no trigger | 0 |  | something that lasts for a time; an action the player starts; a limit of once per scene, session or day; a moment in the fiction that no test or pool marks; an effect that changes a pool; a test of one skill, not of a whole test category; a spend from the GM's pool |
| Light on the Hollow Ferry |  | no trigger | 0 |  | something that lasts for a time; a moment in the fiction that no test or pool marks; a test of one skill, not of a whole test category; a limit of once per scene, session or day; an action the player starts; an effect that changes a pool; a condition gained, held or lost |
| Light on the Quiet Tide |  | no trigger | 0 |  | a test of one skill, not of a whole test category; something that lasts for a time; a moment in the fiction that no test or pool marks; an effect that changes a pool; a condition gained, held or lost; a limit of once per scene, session or day; an action the player starts; a spend from a pool of the party |
| Light on the Black Wick |  | no trigger | 0 |  | a condition gained, held or lost; something that lasts for a time; a limit of once per scene, session or day; a spend from the GM's pool; an action the player starts; a moment in the fiction that no test or pool marks; an effect that changes a pool |
| Ward against the Grey Causeway |  | no trigger | 0 |  | something that lasts for a time; a moment in the fiction that no test or pool marks; an effect that changes a pool; a spend from the GM's pool; an action the player starts; a limit of once per scene, session or day; a spend from a pool of the party |
| Ember of the Grey Bell |  | no trigger | 0 |  | a spend from the GM's pool; something that lasts for a time; an action the player starts; a moment in the fiction that no test or pool marks; a condition gained, held or lost; an effect that changes a pool; a limit of once per scene, session or day |
| Bell of the Grey Bell |  | no trigger | 0 |  | a test of one skill, not of a whole test category; something that lasts for a time; a moment in the fiction that no test or pool marks; a condition gained, held or lost |
| Bell of the Broken Reed |  | no trigger | 0 |  | something that lasts for a time; a limit of once per scene, session or day; a condition gained, held or lost; a moment in the fiction that no test or pool marks; a spend from the GM's pool; an action the player starts; an effect that changes a pool |
| Salt of the Black Bell |  | no trigger | 0 |  | something that lasts for a time; a moment in the fiction that no test or pool marks; an effect that changes a pool; a condition gained, held or lost; a test of one skill, not of a whole test category |
| Light on the Tarred Ferry |  | no trigger | 0 |  | a spend from the GM's pool; something that lasts for a time; an action the player starts; a moment in the fiction that no test or pool marks; a limit of once per scene, session or day; a test of one skill, not of a whole test category |
| Light on the Low Lamp |  | no trigger | 0 |  | a test of one skill, not of a whole test category; something that lasts for a time; a spend from a pool of the party; a moment in the fiction that no test or pool marks; a condition gained, held or lost; an effect that changes a pool |
| Ward against the Tarred Bell |  | no trigger | 0 |  | a test of one skill, not of a whole test category; something that lasts for a time; a moment in the fiction that no test or pool marks; a spend from a pool of the party; an effect that changes a pool; a limit of once per scene, session or day |
| Night Watch | yes | no rule in it | 0 |  |  |
| Stand the Planks | yes | no trigger | 0 |  | a test of one skill, not of a whole test category; a standing state in the fiction |
| Read the Water | yes | no trigger | 0 |  | a test of one skill, not of a whole test category; a moment in the fiction that no test or pool marks |
| Muffled Oars | yes | no trigger | 0 |  | a test of one skill, not of a whole test category; a moment in the fiction that no test or pool marks |
| Waist Deep | yes | drafted | 1 |  |  |
| Firm Footing Found | yes | no trigger | 0 |  | a condition gained, held or lost |
| First to Know | yes | no trigger | 0 |  | a test of one skill, not of a whole test category; a moment in the fiction that no test or pool marks |
| Ringing Voice | yes | no trigger | 0 |  | something that lasts for a time; a moment in the fiction that no test or pool marks |
| Fair Price Struck | yes | no trigger | 0 |  | a test of one skill, not of a whole test category; a limit of once per scene, session or day; a moment in the fiction that no test or pool marks |
| Every Name Entered | yes | no trigger | 0 |  | a test of one skill, not of a whole test category; a moment in the fiction that no test or pool marks |
| Trim and Feed | yes | no trigger | 0 |  | a rest; a moment in the fiction that no test or pool marks; an effect that changes a pool |
| The Clean Flame | yes | no trigger | 0 |  | a moment in the fiction that no test or pool marks |

## Drafted rules

### Borrowed Luck

```
on test skill-test failed
for party
when owner pool spark >= 1
ask "When an ally within reach fails a Skill Test, you may spend 1 Spark." cost 1 spark
```

### Lamplight Vow

```
on test dread-test declared
for party
remind "Allies within 10 metres of a lamp you tend gain +2 dice on Dread Tests."
```

### Last Lamp Standing

```
on test nerve-test declared
for self
remind "While yours is the only light in the scene, you gain 2 dice on Nerve Tests and Grit Tests, and Dread Tests cannot make you Shaken."
```

```
on test grit-test declared
for self
remind "While yours is the only light in the scene, you gain 2 dice on Nerve Tests and Grit Tests, and Dread Tests cannot make you Shaken."
```

### Dread Acquaintance

```
on test dread-test failed
for self
remind "When you fail a Dread Test, you may take 2 Daze instead of gaining 1 Dread."
```

### Waist Deep

```
on test grit-test declared
for self
remind "When you make a Grit Test against cold or water, add 2 dice."
```
