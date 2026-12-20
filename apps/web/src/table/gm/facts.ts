import { computed } from "vue";
import { useSession } from "../session";

/** Who can be told a fact: the characters a player holds. */
export function useReaders() {
  const store = useSession();
  const players = computed(() =>
    (store.view?.characters ?? []).flatMap((c) => (c.seat ? [{ seat: c.seat, name: c.name }] : [])),
  );
  const names = (seats: string[]) =>
    players.value
      .filter((p) => seats.includes(p.seat))
      .map((p) => p.name)
      .join(", ");
  return { players, names };
}
