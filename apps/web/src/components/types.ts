import type { IconName } from "./icons";

export type PoolRole = "harm" | "own" | "party" | "gm";
export type PoolMark = "slash" | "cross";

export interface PoolThreshold {
  /** The state applies when the value is greater than this. */
  above: number;
  label: string;
}

export interface PoolRowProps {
  label: string;
  /** Whose pool it is, named in the buttons where several people's share a screen. */
  who?: string | undefined;
  value: number;
  min?: number | undefined;
  /** Without a maximum there are no boxes and no upper bound. */
  max?: number | undefined;
  role: PoolRole;
  mark?: PoolMark | undefined;
  /** 2 for the second pool of a kind, which takes that kind's other shade. */
  shade?: 1 | 2 | undefined;
  valueWord: string;
  scopeLabel?: string | undefined;
  thresholds?: PoolThreshold[] | undefined;
  note?: string | undefined;
  href?: string | undefined;
  changed?: boolean | undefined;
  locked?: boolean | undefined;
  /** The heading level of the pool's name, to fit the outline it sits in. */
  level?: number | undefined;
}

export interface PoolListItem extends PoolRowProps {
  id: string;
}

export interface NavItem {
  id: string;
  label: string;
  href: string;
  icon: IconName;
}

export interface Choice {
  id: string;
  label: string;
  hint?: string | undefined;
  /** The hint names conditions, and is marked as such. */
  condition?: boolean | undefined;
  disabled?: boolean | undefined;
  /** The one to take when in doubt. */
  primary?: boolean | undefined;
}

export interface RuledItem {
  id: string;
  label: string;
  hint?: string | undefined;
  href?: string | undefined;
  icon?: IconName | undefined;
  /** Switched off: struck through and not a link. */
  off?: boolean | undefined;
}

export interface SlipAnswer {
  id: string;
  label: string;
}

export type StripTone = "ok" | "ink" | "plain";

export interface StripAction {
  id: string;
  label: string;
  icon?: IconName | undefined;
}
