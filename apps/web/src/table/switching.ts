import type { Lobby } from "@hireling/shared";
import { current, unsentIn } from "./kept";

/**
 * What would be lost or opened by leaving the seat this phone holds for another; empty when there is
 * nothing. `to` names the character taken, or the GM seat; neither for a character still to be added.
 */
export function switchWarning(lobby: Lobby | null, to: { character?: string | undefined; gm?: boolean | undefined }): string {
  const held = lobby?.mine ? lobby.characters.find((c) => c.mine) : undefined;
  // A phone with a seat and no character of its own holds the GM seat.
  const gmSeat = Boolean(lobby?.mine) && !lobby?.characters.some((c) => c.mine);
  if ((!held && !gmSeat) || (held && to.character === held.id) || (gmSeat && to.gm)) return "";
  const lost = unsentIn(current());
  return [
    held ? `This phone holds ${held.name} and gives that character up.` : "This phone holds the GM seat and gives it up.",
    lost ? `${lost} unsent ${lost === 1 ? "change is" : "changes are"} lost.` : "",
    to.gm && !lobby?.hasGm ? "As GM it shows the enemies, the GM's rules and the adventure." : "",
  ]
    .filter(Boolean)
    .join(" ");
}
