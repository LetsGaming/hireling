import { readFileSync } from "node:fs";
import type { CharacterData, Command, SystemDefinition } from "@hireling/shared";
import { CommandError, resolve } from "../src/session/commands.js";
import { project, type Table, type Viewer } from "../src/session/project.js";
import { apply, emptyState, type SessionEvent, type SessionState } from "../src/session/state.js";

export const definition = JSON.parse(
  readFileSync(new URL("../../../fixtures/systems/d20-fragment.json", import.meta.url), "utf8"),
) as SystemDefinition;

export const gm: Viewer = { seat: "seat-gm", kind: "gm" };
export const wren: Viewer = { seat: "seat-wren", kind: "player" };
export const osk: Viewer = { seat: "seat-osk", kind: "player" };

export const table: Table = { hasGm: true, gmSecrets: true, partyPools: new Set(["resolve-dice"]), definition };

const character = (name: string, secret: string): CharacterData => ({
  name,
  fields: { calling: "Warden" },
  intro: `${name} keeps the lamp.`,
  attributes: { might: 3 },
  abilities: [{ id: "lamplight-ward", label: "Lamplight Ward" }],
  items: [{ label: "Billhook" }],
  background: [{ heading: "Secrets", text: secret }],
  pools: { "hit-points": { value: 2, max: 8 }, "spell-slots": { value: 1, max: 2 } },
});

export function newGame(): SessionState {
  const state = emptyState();
  const setup: SessionEvent[] = [
    { type: "character-added", id: "wren", seat: wren.seat, data: character("Wren", "WREN-SECRET") },
    { type: "character-added", id: "osk", seat: osk.seat, data: character("Osk", "OSK-SECRET") },
    { type: "shared-pool-added", pool: "resolve-dice", value: 3, max: 5 },
    { type: "shared-pool-added", pool: "gloom", value: 2, max: 6 },
  ];
  for (const event of setup) apply(state, event);
  return state;
}

/** Runs a command the way the server does and applies its events. */
export function run(state: SessionState, viewer: Viewer, command: Command, hasGm = true): SessionEvent[] {
  if (command.type === "undo") throw new CommandError("invalid");
  const events = resolve(command, viewer, state, { definition, hasGm });
  for (const event of events) apply(state, event);
  return events;
}

export const view = (state: SessionState, viewer: Viewer, over: Partial<Table> = {}) =>
  // A table without a GM has nothing only a GM may read, unless a test says the seat is merely empty.
  project(state, viewer, { ...table, gmSecrets: over.hasGm ?? true, ...over });
