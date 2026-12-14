import type { PublicDefinition } from "@hireling/shared";
import type { Asset } from "./api";

/** The maxima of a saved enemy, in the words of the system. */
export const maximaOf = (asset: Asset, definition: PublicDefinition | null): string =>
  Object.entries(asset.pools ?? {})
    .map(([id, max]) => `${definition?.pools.find((p) => p.id === id)?.label ?? id} ${max}`)
    .join(", ");
