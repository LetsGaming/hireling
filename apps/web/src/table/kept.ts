/**
 * What this phone keeps about a table is filed by campaign, so that switching loses nothing. The server
 * alone knows which campaign the table cookie stands for; the phone notes it here for a start without one.
 */
import { durable } from "./durable";

const CURRENT = "hireling.campaign";
const CACHE = "hireling.cache";
const UNSENT = "hireling.unsent";
const NAMES = [CACHE, UNSENT, "hireling.looked-up", "hireling.read-facts"];

export const keyFor = (name: string, campaign: string | null): string => (campaign ? `${name}:${campaign}` : name);
export const current = (): string | null => localStorage.getItem(CURRENT);
export const keyOf = (name: string): string => keyFor(name, current());

export function setCurrent(campaign: string | null): void {
  if (campaign) localStorage.setItem(CURRENT, campaign);
  else localStorage.removeItem(CURRENT);
}

/** This campaign is the one in use. What was kept before campaigns were told apart belongs to the first one named. */
export function follow(campaign: string): void {
  try {
    if (!current()) {
      for (const name of NAMES) {
        const value = durable.getItem(name);
        if (value === null) continue;
        durable.setItem(keyFor(name, campaign), value);
        durable.removeItem(name);
      }
    }
    setCurrent(campaign);
  } catch {
    // A full store: everything stays where it is, and the next naming tries again.
  }
}

function read<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null") as T | null;
  } catch {
    return null;
  }
}

/** Names the campaign of data kept without one, from the cached copy, before anything can change campaigns. */
export function adopt(): void {
  const campaign = read<{ lobby?: { campaign?: { id?: string } } }>(CACHE)?.lobby?.campaign?.id;
  if (!current() && campaign) follow(campaign);
}

/** Changes of a campaign that have not reached the server. */
export function unsentIn(campaign: string | null): number {
  const kept = read<{ queue?: unknown[]; failed?: unknown[] }>(keyFor(UNSENT, campaign));
  return (kept?.queue?.length ?? 0) + (kept?.failed?.length ?? 0);
}

/** Drops the copy of a seat this phone no longer holds there, and counts the unsent changes that went with it. */
export function dropOtherSeat(campaign: string, seat: string | null): number {
  const cached = read<{ view?: { me?: { seat?: string } } }>(keyFor(CACHE, campaign));
  if (!cached || cached.view?.me?.seat === seat) return 0;
  const lost = unsentIn(campaign);
  for (const name of NAMES) durable.removeItem(keyFor(name, campaign));
  return lost;
}

export function forgetCampaign(campaign: string): void {
  for (const name of NAMES) durable.removeItem(keyFor(name, campaign));
  if (current() === campaign) setCurrent(null);
}
