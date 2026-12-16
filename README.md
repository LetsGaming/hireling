# Hireling

A self-hosted companion for tabletop roleplaying sessions. It keeps track, reminds players of abilities they would forget and makes rules quick to look up. It never rolls dice and never plays the game.

The engine is system-agnostic: a game is data, not code.

**Status:** not released yet. It runs from source. It has not been tried at a real table or on real phones.

## Install

You need Docker with Compose.

```sh
git clone https://github.com/LetsGaming/hireling.git && cd hireling
docker compose up -d --build
docker compose logs api
```

Open http://localhost:8080/admin and enter the setup code from the log. For released images, HTTPS, backup and upgrade, read [Set up and run](docs/setup.md).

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

## Documents

- [Set up and run](docs/setup.md)
- [Add a system](docs/adding-a-system.md)
- [Write an extraction profile](docs/writing-a-profile.md)
- [Technical spec](docs/TTRPG%20Session%20Companion%20%E2%80%94%20Technical%20Spec.md)
- [Implementation plan](docs/TTRPG%20Session%20Companion%20%E2%80%94%20Implementation%20Plan.md)
- [Design system](docs/design-system/README.md) and [mockups](docs/mockups/README.md)
- [Contributing](CONTRIBUTING.md)

## Books and copyright

This repository holds no publisher content, and contributions must not add any, with one exception: content its publisher released under an open licence, committed with the attribution it asks for (see [NOTICE](NOTICE)). Each instance imports the books its group owns, and their text stays in that instance.

To try Hireling without a book, sign in as admin and install the ready-made rulebook under "Try without a book". The same page installs any rulebook file (a game definition as JSON).

## Licence

AGPL-3.0-or-later. See [LICENSE](LICENSE). The mockup fonts are under the SIL Open Font License.
