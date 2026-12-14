import type { Lobby, PublicDefinition } from "@hireling/shared";
import { ApiError, request } from "../admin/api";

export interface Claim {
  playerName: string;
  character?: string;
  newCharacter?: { name: string; pools: Record<string, number> };
  gm?: boolean;
  pin?: string;
  takeOver?: boolean;
}

export const tableApi = {
  systems: () => request<{ id: string; name: string }[]>("GET", "/api/systems"),
  createCampaign: (json: { name: string; systemId: string; invite?: string }) =>
    request<{ id: string; roomCode: string }>("POST", "/api/campaigns", { json }),
  join: (roomCode: string) => request("POST", "/api/join", { json: { roomCode } }),
  lobby: () => request<Lobby>("GET", "/api/table"),
  definition: () => request<PublicDefinition>("GET", "/api/table/definition"),
  claim: (json: Claim) => request("POST", "/api/table/claim", { json }),
  portrait: (character: string, file: File) => {
    const form = new FormData();
    form.append("file", file);
    return request("POST", `/api/table/characters/${encodeURIComponent(character)}/portrait`, { form });
  },
  setPin: (pin: string, current?: string) =>
    request("POST", "/api/table/pin", { json: { pin, ...(current ? { current } : {}) } }),
  leave: () => request("POST", "/api/table/leave", { json: {} }),
};

const REASONS: Record<string, string> = {
  "not-found": "Nothing was found under that code.",
  taken: "Another phone holds this seat.",
  "wrong-pin": "Wrong PIN. Each failure makes the next wait longer.",
  locked: "Too many wrong PINs. Wait a while, then try again.",
  "not-allowed": "That is not allowed from this phone.",
  invalid: "The server did not accept that.",
};

export const reasonOf = (error: unknown): string => (error instanceof ApiError ? error.message : "");

/** Says what went wrong in words. */
export function words(error: unknown): string {
  if (!(error instanceof ApiError)) return "Something went wrong.";
  if (error.status === 0) return "The server does not answer. Check the network, then try again.";
  if (error.status === 429 && !(error.message in REASONS)) return "Too many attempts. Wait a minute, then try again.";
  return REASONS[error.message] ?? error.message;
}
