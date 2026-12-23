import type { CharacterPreview, Lobby, PublicDefinition, RememberedCampaign } from "@hireling/shared";
import { ApiError, request } from "../admin/api";
import type { Adventure } from "./adventure";
import { gmPeekHeaders } from "./gmPeek";

export interface Claim {
  playerName: string;
  character?: string;
  gm?: boolean;
  pin?: string;
  takeOver?: boolean;
}

/** The shape `GET /api/table/journal` answers with. */
export interface JournalEntry {
  id: string;
  at: string;
  session: number;
  kind: "session" | "pool" | "condition" | "test" | "damage" | "note" | "npc" | "scene" | "reveal" | "sheet" | "goal" | "setup";
  part?: "entry" | "attribute" | "skill" | "derived" | "score" | "maximum" | "pool" | "name" | "field" | "intro" | "background";
  who?: string;
  ref?: string;
  text?: string;
  skill?: string;
  name?: string;
  to?: string;
  amount?: number;
  what?: "started" | "paused" | "resumed" | "ended" | "added" | "removed" | "declared" | "passed" | "failed" | "skipped" | "opened" | "set" | "achieved" | "allowed";
  npc?: string;
  by?: string;
  undo?: true;
  /** What was picked, on a step of a character's setup. */
  picked?: string;
  /** What this line was gathered from, oldest first. */
  steps?: JournalEntry[];
}

/** The shape `GET /api/table/assets` answers with. */
export interface Asset {
  /** Absent for a statblock of the rulebook. */
  id?: string;
  kind: "enemy" | "item";
  name: string;
  version: number;
  /** Pool maxima, sent to the GM only. */
  pools?: Record<string, number>;
  note?: string;
  /** The player who saved it. */
  by?: string;
  /** The viewer saved it. */
  mine?: true;
  fromBook?: true;
}

/** The server answers with no more names than this. */
export const MAX_ASSETS = 20;

export const tableApi = {
  adventure: () => request<Adventure>("GET", "/api/table/adventure", { headers: gmPeekHeaders() }),
  openScene: (index: number) => request("POST", `/api/table/adventure/scenes/${index}/open`, { json: {} }),
  systems: () => request<{ id: string; name: string; attribution?: string }[]>("GET", "/api/systems"),
  createCampaign: (json: { name: string; systemId: string; password: string; invite?: string }) =>
    request<{ id: string; roomCode: string }>("POST", "/api/campaigns", { json }),
  join: (roomCode: string) => request("POST", "/api/join", { json: { roomCode } }),
  lobby: () => request<Lobby>("GET", "/api/table"),
  campaigns: () => request<RememberedCampaign[]>("GET", "/api/table/campaigns"),
  switchCampaign: (id: string) =>
    request("POST", `/api/table/campaigns/${encodeURIComponent(id)}/switch`, { json: {} }),
  removeCampaign: (id: string) => request("DELETE", `/api/table/campaigns/${encodeURIComponent(id)}`),
  definition: () => request<PublicDefinition>("GET", "/api/table/definition"),
  /** Only of a character nobody has held yet. */
  preview: (character: string) =>
    request<CharacterPreview>("GET", `/api/table/characters/${encodeURIComponent(character)}/preview`),
  claim: (json: Claim) => request("POST", "/api/table/claim", { json }),
  /** Gives this phone the right to manage the campaign. */
  unlock: (password: string) => request("POST", "/api/table/unlock", { json: { password } }),
  removePortrait: (character: string) =>
    request("DELETE", `/api/table/characters/${encodeURIComponent(character)}/portrait`),
  portrait: (character: string, file: File) => {
    const form = new FormData();
    form.append("file", file);
    return request("POST", `/api/table/characters/${encodeURIComponent(character)}/portrait`, { form });
  },
  setPin: (pin: string, current?: string) =>
    request("POST", "/api/table/pin", { json: { pin, ...(current ? { current } : {}) } }),
  leave: () => request("POST", "/api/table/leave", { json: {} }),
  journal: () => request<JournalEntry[]>("GET", "/api/table/journal"),
  /** `saved` leaves out the statblocks of the rulebook. */
  assets: (q = "", saved = false) => {
    const query = new URLSearchParams({ ...(q ? { q } : {}), ...(saved ? { saved: "true" } : {}) }).toString();
    return request<Asset[]>("GET", `/api/table/assets${query ? `?${query}` : ""}`);
  },
  saveAsset: (json: { npc: string; name?: string } | { kind: Asset["kind"]; name: string; note?: string }) =>
    request<{ id: string }>("POST", "/api/table/assets", { json }),
  removeAsset: (id: string) => request("DELETE", `/api/table/assets/${encodeURIComponent(id)}`),
};

const REASONS: Record<string, string> = {
  "not-found": "That is not here, or not for this phone.",
  taken: "Another phone holds this seat.",
  "wrong-pin": "Wrong PIN. Each failure makes the next wait longer.",
  "wrong-password": "Wrong password. Each failure makes the next wait longer.",
  locked: "Too many wrong tries. Wait a while, then try again.",
  "not-allowed": "This phone is not allowed to do that. Ask the GM.",
  invalid: "Check what you entered and try again.",
};

export const reasonOf = (error: unknown): string => (error instanceof ApiError ? error.message : "");

/** Says what went wrong in words. */
export function words(error: unknown): string {
  if (!(error instanceof ApiError)) return "That did not work. Try again.";
  if (error.status === 0) return "The server does not answer. Check the network, then try again.";
  if (error.status === 429 && !(error.message in REASONS)) return "Too many attempts. Wait a minute, then try again.";
  return REASONS[error.message] ?? error.message;
}
