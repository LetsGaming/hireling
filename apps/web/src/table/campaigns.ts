/**
 * The campaigns this phone has joined. Every call that can change the table cookie takes its turn here:
 * an answer arriving late would bring back the cookie of the campaign just left.
 */
import type { RememberedCampaign } from "@hireling/shared";
import { tableApi } from "./api";
import { current, dropOtherSeat, follow, forgetCampaign, setCurrent } from "./kept";
import { attach, detach } from "./session";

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
      if (lobby) {
        follow(lobby.campaign.id);
        dropOtherSeat(lobby.campaign.id, lobby.mine);
      } else await list().catch(() => undefined);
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
      forgetCampaign(id);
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
