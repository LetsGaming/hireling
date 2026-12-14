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

Over plain HTTP on a home network everything works except what browsers allow only on HTTPS: installing the app, using it offline and keeping the screen on. On HTTPS the sign-in cookies are marked `Secure`; set `COOKIE_SECURE=true` to refuse anything else.

## Documents

- [Technical spec](docs/TTRPG%20Session%20Companion%20%E2%80%94%20Technical%20Spec.md)
- [Implementation plan](docs/TTRPG%20Session%20Companion%20%E2%80%94%20Implementation%20Plan.md)
- [Design system](docs/design-system/README.md) and [mockups](docs/mockups/README.md)
- [Contributing](CONTRIBUTING.md)

## Books and copyright

This repository holds no publisher content, and contributions must not add any. Each instance imports the books its group owns, and their text stays in that instance.

## Licence

AGPL-3.0-or-later. See [LICENSE](LICENSE). The mockup fonts are under the SIL Open Font License.
