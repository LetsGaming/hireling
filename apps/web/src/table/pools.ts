import type { Target } from "@hireling/shared";
import type { PoolListItem } from "../components/types";
import { poolDone } from "./sheet";
import type { SessionStore } from "./store";

/** A kind's pools take its shades in the order they are listed; a third starts over. */
export function poolShade(pools: readonly { id: string; role: string }[], id: string): 1 | 2 {
  const role = pools.find((pool) => pool.id === id)?.role;
  const place = pools.filter((pool) => pool.role === role).findIndex((pool) => pool.id === id);
  return place % 2 === 1 ? 2 : 1;
}

export function changePool(store: SessionStore, target: Target, row: PoolListItem, delta: number): void {
  if (!delta) return;
  // On a pool of damage a plus means more damage taken, which a bare "+1" reads the wrong way round.
  const change = row.role === "harm" ? (delta < 0 ? "heal " : "hurt ") : delta < 0 ? "−" : "+";
  const short = `${row.label} ${change}${Math.abs(delta)}`;
  store.send({ type: "pool.change", target, pool: row.id, delta }, { done: poolDone(row, row.value + delta), short });
}

/** Tapping a box sets the value to it; tapping the last filled box empties it. */
export function deltaFor(value: number, box: number | undefined): number {
  if (box === undefined) return 0;
  return (box === value ? box - 1 : box) - value;
}
