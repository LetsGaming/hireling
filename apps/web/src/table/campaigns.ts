/**
 * The campaigns this phone has joined. Every call that can change the table cookie takes its turn here:
 * an answer arriving late would bring back the cookie of the campaign just left.
 */
import type { RememberedCampaign } from "@hireling/shared";
import { ref } from "vue";
import { tableApi } from "./api";
import { clearDrafts } from "./build/drafts";
import { current, dropOtherSeat, follow, forgetCampaign, setCurrent } from "./kept";
import { attach, detach } from "./session";

const LISTED = "hireling.campaigns";

/** Unsent changes that a change of campaign found to belong to a seat since lost. */
export const droppedUnsent = ref(0);

/** The list as it last came, for a phone without a connection. */
export function lastListed(): RememberedCampaign[] {
  try {
    return JSON.parse(localStorage.getItem(LISTED) ?? "[]") as RememberedCampaign[];
  } catch {
    return [];
  }
}

function keepListed(found: RememberedCampaign[]): void {
  try {
    localStorage.setItem(LISTED, JSON.stringify(found));
  } catch {
    // A full store only costs the offline copy.
  }
}

let last: Promise<unknown> = Promise.resolve();

function turn<T>(work: () => Promise<T>): Promise<T> {
  const next = last.then(work);
  last = next.catch(() => undefined);
  return next;
}

async function list(): Promise<RememberedCampaign[]> {
  const found = await tableApi.campaigns();
  const active = found.find((item) => item.active);
  if (active) follow(active.id);
  keepListed(found);
  return found;
}

/** Asking also renews the sign-in of the campaign in use. */
export const rememberedCampaigns = (): Promise<RememberedCampaign[]> => turn(list);

/** `target` is the campaign asked for, where it is known before the server answers. */
function move<T>(request: () => Promise<T>, target: string | null = null): Promise<T> {
  return turn(async () => {
    if (!current()) await list();
    const from = current();
    await detach();
    try {
      // Noted first: another tab, whose connection the server now closes, must not take it for a lost seat.
      setCurrent(target);
      const answer = await request().catch((error: unknown) => {
        setCurrent(from);
        throw error;
      });
      const lobby = await tableApi.lobby().catch(() => null);
      let dropped = 0;
      if (lobby) {
        follow(lobby.campaign.id);
        dropped = dropOtherSeat(lobby.campaign.id, lobby.mine);
      } else await list().catch(() => undefined);
      // The list on the start page may be read without a connection next.
      const now = current();
      if (now) keepListed(lastListed().map((item) => ({ ...item, active: item.id === now })));
      droppedUnsent.value = dropped;
      // Typed text belongs to the sheet it was typed into.
      if (dropped || current() !== from) clearDrafts();
      return answer;
    } finally {
      attach();
    }
  });
}

export const joinCampaign = (roomCode: string) => move(() => tableApi.join(roomCode));
export const createCampaign = (json: Parameters<typeof tableApi.createCampaign>[0]) =>
  move(() => tableApi.createCampaign(json));
export const switchCampaign = (id: string) => move(() => tableApi.switchCampaign(id), id);

export const removeCampaign = (id: string): Promise<void> =>
  turn(async () => {
    await detach();
    try {
      await tableApi.removeCampaign(id);
      if (current() === id) clearDrafts();
      forgetCampaign(id);
      keepListed(lastListed().filter((item) => item.id !== id));
    } finally {
      attach();
    }
  });

/** On start and whenever the app comes back to the front. */
export function keepSignedIn(): void {
  const renew = () => void rememberedCampaigns().catch(() => undefined);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") renew();
  });
  renew();
}

/**
 * Puts the phone on this campaign, for the screens of the table, which answer for the one it is on.
 * False when it does not hold the campaign and was given no room code to join it with.
 */
export async function onCampaign(id: string, roomCode?: string): Promise<boolean> {
  if ((await tableApi.lobby().then((lobby) => lobby.campaign.id, () => null)) === id) return true;
  if ((await rememberedCampaigns()).some((item) => item.id === id)) await switchCampaign(id);
  else if (roomCode) await joinCampaign(roomCode);
  else return false;
  return true;
}
