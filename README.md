# Hireling

A self-hosted companion for tabletop roleplaying sessions. It keeps track, reminds players of abilities they would forget and makes rules quick to look up. It never rolls dice and never plays the game.

The engine is system-agnostic: a game is data, not code.

**Status:** early development. Nothing is ready to use yet.

## Develop

Requirements: Node 24, pnpm, Python 3.12, Docker.

```sh
pnpm install
pnpm build && pnpm typecheck && pnpm lint && pnpm test

cd services/importer
python -m venv .venv
. .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -e ".[dev]"
pytest
```

Run the whole stack with `docker compose up --build`, then open http://localhost:8080.

Phones can play over plain HTTP on a home network, except for what browsers allow only on HTTPS: installing the app, using it offline and keeping the screen on. The admin pages need HTTPS or `localhost`; `COOKIE_SECURE=false` allows them over plain HTTP, and `COOKIE_SECURE=true` requires HTTPS for players too. An HTTPS proxy in front should set `X-Forwarded-Proto`.

## Documents

- [Technical spec](docs/TTRPG%20Session%20Companion%20%E2%80%94%20Technical%20Spec.md)
- [Implementation plan](docs/TTRPG%20Session%20Companion%20%E2%80%94%20Implementation%20Plan.md)
- [Design system](docs/design-system/README.md) and [mockups](docs/mockups/README.md)
- [Contributing](CONTRIBUTING.md)

## Books and copyright

This repository holds no publisher content, and contributions must not add any, with one exception: content its publisher released under an open licence, committed with the attribution it asks for (see [NOTICE](NOTICE)). Each instance imports the books its group owns, and their text stays in that instance.

To try Hireling without a book, sign in as admin and install the ready-made game under "Try without a book". The same page installs any definition file.

## Licence

AGPL-3.0-or-later. See [LICENSE](LICENSE). The mockup fonts are under the SIL Open Font License.
