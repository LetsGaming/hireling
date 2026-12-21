# Designs

A design is another look for the whole app: every player, GM, admin and shared screen. It is a folder of
plain CSS, fonts and pictures. No component changes, and no build step of its own. The app comes with its
default design only; `mydesign` below stands for a folder you make.

## Switch a design on

Put the name in `.env` next to the compose file and recreate the web container:

```
DESIGN=mydesign
```

```
docker compose up -d web
```

With the released images, add `-f compose.release.yaml`. Remove the line and run the command again to go
back to the default design. Nothing is rebuilt, and no data changes.

Open apps take the new design the next time they are opened or brought to the front: the service worker
updates and the app reloads once. A design stays available offline.

If the name has no folder with a `design.css`, the app starts in the default design and the web container
says why (`docker compose logs web`). Nothing in an address or in the page can choose a design.

### Where the folder goes

Keep it in a folder next to the compose file and mount it, in `compose.override.yaml`. A released image needs
nothing else:

```yaml
services:
  web:
    volumes:
      - ./designs:/designs:ro
```

Then `DESIGN=mydesign` serves `./designs/mydesign`. A folder in `apps/web/public/designs` is built into an
image you build yourself; a mounted design comes before a built-in one of the same name. After a change to its files, run `docker compose restart web`.

## Make a design

```
apps/web/public/designs/mydesign/
  design.css        required, the only file the app loads
  fonts/*.woff2     self-hosted fonts with an open licence, and their licence text
  *.svg, *.png      pictures it uses
```

Rules:

- The name holds `a-z`, `0-9` and `-`. File names hold letters, digits, `.`, `_`, `-` and `/`.
- Refer to files with relative addresses (`url("fonts/x.woff2")`). Never load anything from another host.
- `design.css` may `@import` other CSS files of the folder.

The app's own styles are in the cascade layer `app`. Rules of a design have no layer, so they win whatever
their selectors weigh. Write plain selectors. Do not use `!important`.

### Colours, type and themes

The default tokens are in `docs/design-system/tokens.css`. A design that redefines them changes most of
the look. It must give both themes, in the three places the app uses:

```css
:root {
  --paper: #101418; /* dark, also the browser bar: a plain colour */
  --ink: #eef2f5;
  --font-serif: "My Display", serif;
  --font-sans: "My Text", sans-serif;
}
:root[data-theme="light"] {
  --paper: #ffffff;
  --ink: #101418;
}
@media (prefers-color-scheme: light) {
  :root:not([data-theme]) {
    --paper: #ffffff;
    --ink: #101418;
  }
}
@font-face {
  font-family: "My Text";
  font-display: swap;
  src: url("fonts/my-text.woff2") format("woff2");
}
```

The tokens of the default look:

| Use | Tokens |
| --- | --- |
| Ground and text | `--paper`, `--paper-raised`, `--paper-sunken`, `--ink`, `--soot` |
| Lines | `--rule`, `--rule-strong` |
| Actions | `--lantern`, `--on-lantern`, `--lantern-ink` |
| Pools, first and second of a kind | `--harm`, `--harm-2`, `--resource`, `--resource-2`, `--party`, `--party-2`, `--gm` |
| States | `--ok`, `--condition`, `--note`, `--on-note` |
| Unused by the default, free for a design | `--lantern-pool`, `--shadow-lift` |
| Type, shape and size | `--font-serif`, `--font-sans`, `--radius-sheet`, `--radius-control`, `--radius-pill`, `--touch-min`, `--pool-box`, `--space-1` to `--space-8` |

A design that keeps the colour code gives every meaning its own colour. `docs/design-system/README.md`
says what each one means.

A token that the design sets only under `:root` has that value in both themes. `--paper` must be a plain
colour, not a function: the app copies it to the browser's own bar (`theme-color`).

### Layout and shape

The page names its screen on the root element, so a design can rearrange one screen:

```css
:root[data-screen="gm"] .gm-grid { grid-template-columns: 1fr; }
.screen-head { border-bottom: 0; }
.pool { border-radius: 12px; }
```

Screen names are the `screen` entries in `apps/web/src/router.ts`: `start`, `play`, `gm`, `rules`, `rule`,
`journal`, `party`, `admin`, `admin-review` and so on.

Hooks to use. Read the component for the parts inside each.

| Part | Selector |
| --- | --- |
| Every screen: header, content, foot | `.screen`, `.screen-head`, `.screen-main`, `.screen-foot` |
| Table screens, admin screens | `.table-screen`, `.admin` |
| Dock, panel over it, navigation, tabs | `.dock`, `.over`, `.panel-body`, `.bottom-nav`, `.tabs` |
| Buttons, links, fields, tags, chips | `.btn` (`.primary`, `.line`, `.destructive`), `.link`, `.field`, `.check`, `.tag`, `.chip` |
| One icon | `.icon[data-icon="back"]` |
| Character sheet | `.sheet-strip`, `.pools`, `.pool` (`.role-harm` and so on, `.shade-2` for the second of a kind), `.boxes`, `.box`, `.condition`, `.details` |
| GM table | `.gm-top`, `.gm-grid`, `.gm-panel[data-part="enemies"]`, `.npc`, `.gm-character`, `.zones` |
| Rules, journal, party, choices | `.rule-rows`, `.rule-entry`, `.entries`, `.mates`, `.choice-block` |
| Admin | `.part`, `.part[data-part="players"]`, `.review`, `.entry-row`, `.detail-entry` |
| Panels | `.declare`, `.condition-panel`, `.damage-panel`, `.reminder-panel`, `.facts-panel`, `.slip`, `.result` |

Sections of one kind carry `data-part`. Keep to these classes and attributes, not to element order.

A design moves things with CSS (`grid`, `flex`, `order`, `display: contents`). It cannot move an element
into another parent, or add text. Where `order` changes what is seen first, the keyboard and screen reader
order stays the old one, so keep them close.

What a design does not change: the colours and icons of the installed app's start-up screen
(`manifest.webmanifest`).

## Look at it and check it

`DESIGN` also works for the development server and the browser checks, for a folder in
`apps/web/public/designs`. It is read when they start, and they stop if the folder is not there.

```
DESIGN=mydesign pnpm --filter @hireling/web dev
DESIGN=mydesign pnpm --filter @hireling/web test:layout
DESIGN=mydesign pnpm --filter @hireling/web test:e2e
```

In PowerShell: `$env:DESIGN = "mydesign"` first, and `$env:DESIGN = ""` afterwards.

`test:layout` opens every screen. It checks overflow, target sizes, focus that is not covered and broken
words at phone, enlarged text and laptop sizes, and runs the WCAG A and AA rules of axe, contrast among
them, on every screen in light and dark. Contrast is measured without
background images and gradients, so give every ground that carries text a background colour too. `pnpm --filter @hireling/web test:layout a11y` runs only the
latter. Some checks hold what the table needs during play (all pools in the first screen of a short phone,
one line for an enemy on a laptop). A design has to meet them too.
