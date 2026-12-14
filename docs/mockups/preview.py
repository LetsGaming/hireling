"""Bundles the journey screens into one self-contained preview.html."""

import base64
import re

# Sheet states that were approved earlier stay as separate files only.
LEFT_OUT = ("play-light", "rule-light", "changed", "offline", "resynced", "send-failed", "later",
            "reminder", "answered", "declared", "declare-other", "declare-table", "states")


def inline_fonts(css, root):
    def data(match):
        raw = base64.b64encode((root / match.group(1)).read_bytes()).decode("ascii")
        return f"url(data:font/woff2;base64,{raw})"

    return re.sub(r"url\((fonts/[^)]+)\)", data, css)


def section(name, body, theme, cls, names):
    def link(match):
        target = match.group(1)
        return f'href="#s-{target}"' if target in names else 'href="#s-index"'

    if name == "index":
        body = body[:body.index("<h2>Sheet states approved earlier")] + "</main></div>"
    body = re.sub(r'href="([a-z0-9-]+)\.html"', link, body)
    body = re.sub(r'\b(id|name)="([^"]+)"', lambda m: f'{m.group(1)}="{name}--{m.group(2)}"', body)
    body = re.sub(r'\b(aria-labelledby|aria-describedby)="([^"]+)"',
                  lambda m: f'{m.group(1)}="{" ".join(f"{name}--{v}" for v in m.group(2).split())}"', body)
    body = re.sub(r'<a class="skip"[^>]*>.*?</a>', "", body)
    return f'<section class="pv {cls}" id="s-{name}" data-theme="{theme}">{body}</section>'


SHELL_CSS = """
.pv{display:none;background:var(--paper);color:var(--ink);min-height:100dvh}
.pv.on{display:block}
"""

ROUTER = """
const show = () => {
  const wanted = document.getElementById(location.hash.slice(1));
  const next = wanted && wanted.classList.contains("pv") ? wanted : document.getElementById("s-index");
  for (const open of document.querySelectorAll(".pv.on, details.menu[open]")) {
    open.classList.remove("on");
    if (open.tagName === "DETAILS") open.open = false;
  }
  next.classList.add("on");
  document.documentElement.dataset.theme = next.dataset.theme;
  window.scrollTo(0, 0);
};
window.addEventListener("hashchange", show);
show();
"""


def write(root, pages):
    css = inline_fonts((root / "direction.css").read_text(encoding="utf-8"), root)
    script = (root / "mock.js").read_text(encoding="utf-8")
    kept = {name: parts for name, parts in pages.items() if name not in LEFT_OUT}
    sections = "\n".join(
        section(name, body, theme, cls, kept) for name, (_, body, theme, cls) in kept.items()
    )
    html = f"""<!doctype html>
<html lang="en" data-theme="dark">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Hireling mockups</title>
<meta name="claude:search" content="Clickable phone screen mockups for Hireling, a companion app for tabletop roleplaying. Tap through the journeys: looking up a rule, setting up a campaign, creating a character, playing a session. All content is invented.">
<style>{css}{SHELL_CSS}</style>
</head>
<body>
{sections}
<script>{script}{ROUTER}</script>
</body>
</html>
"""
    (root / "preview.html").write_text(html, encoding="utf-8")
