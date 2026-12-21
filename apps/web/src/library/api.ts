import { request } from "../admin/api";
import type { RuleHit, RuleView } from "../table/rules";
import { warned } from "./warning";

const rules = (system: string) => `/api/library/${encodeURIComponent(system)}/rules`;

export const libraryApi = {
  search: (system: string, q: string) =>
    request<RuleHit[]>("GET", `${rules(system)}?q=${encodeURIComponent(q)}${warned(system) ? "&warned=1" : ""}`),
  entry: (system: string, id: string) =>
    request<RuleView>("GET", `${rules(system)}/${encodeURIComponent(id)}${warned(system) ? "?warned=1" : ""}`),
};

export const picturePath = (system: string, id: string): string =>
  `/api/library/${encodeURIComponent(system)}/pictures/${encodeURIComponent(id)}${warned(system) ? "?warned=1" : ""}`;

export const bookPath = (system: string): string => `/books/${encodeURIComponent(system)}`;
export const entryPath = (system: string, id: string): string => `${bookPath(system)}/${encodeURIComponent(id)}`;
