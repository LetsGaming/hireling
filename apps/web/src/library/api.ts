import { request } from "../admin/api";
import type { Contents, RuleHit, RuleView } from "../table/rules";
import { warned } from "./warning";

const book = (system: string) => `/api/library/${encodeURIComponent(system)}`;
const rules = (system: string) => `${book(system)}/rules`;

export const libraryApi = {
  contents: (system: string) => request<Contents>("GET", `${book(system)}/contents${warned(system) ? "?warned=1" : ""}`),
  search: (system: string, q: string) =>
    request<RuleHit[]>("GET", `${rules(system)}?q=${encodeURIComponent(q)}${warned(system) ? "&warned=1" : ""}`),
  entry: (system: string, id: string) =>
    request<RuleView>("GET", `${rules(system)}/${encodeURIComponent(id)}${warned(system) ? "?warned=1" : ""}`),
};

export const picturePath = (system: string, id: string): string =>
  `/api/library/${encodeURIComponent(system)}/pictures/${encodeURIComponent(id)}${warned(system) ? "?warned=1" : ""}`;

export const bookPath = (system: string): string => `/books/${encodeURIComponent(system)}`;
export const entryPath = (system: string, id: string): string => `${bookPath(system)}/${encodeURIComponent(id)}`;
