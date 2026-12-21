import type { ImporterApi } from "@hireling/shared";
import type { ReviewEntry, ReviewStatus, SeedProblem } from "./entries";

export interface Step {
  id: string;
  label: string;
  state: "queued" | "running" | "done" | "failed";
}

export interface Job {
  id: string;
  profile: string;
  status: Step["state"];
  error: string | null;
  steps: Step[];
  counts: Record<ReviewStatus, number> | null;
  /** The uploaded file's name, for display only. */
  fileName: string | null;
  /** Whether there is a copy of the book without its GM pages. */
  playerEdition: boolean;
  /** Whether a rulebook was saved from it. */
  saved: boolean;
  /** The kind of goal the book describes, with its card field. */
  goal: { label: string; field: string } | null;
  /** Values of that card field the book has a table for and the importer found none. */
  missingGoalValues: string[];
}

export interface Profile {
  id: string;
  name: string;
  /** Uploaded on this instance, so it can be deleted again. */
  own?: boolean;
}

export const MAX_PROFILE_BYTES = 64 * 1024;

export interface ImportSummary {
  id: string;
  profile: string;
  /** The profile's name as the import began; null for an import from before it was kept. */
  profileName?: string | null;
  /** As last seen: an unfinished import moves on only when its own progress is asked for. */
  status: Step["state"];
  createdAt: string;
  fileName: string | null;
  /** Whether a rulebook was saved from it. */
  saved: boolean;
  /** How many pictures of the book are kept. */
  pictures: number;
  /** Whether they are shown to a reader who is in no campaign. */
  publicPictures: boolean;
}

export const MAX_BOOK_BYTES = 150 * 1024 * 1024;
export const MAX_SHEET_BYTES = 50 * 1024 * 1024;
export const MAX_DEFINITION_BYTES = 10 * 1024 * 1024;

/** A game that ships with the app as a ready-made definition. */
export interface BundledSystem {
  id: string;
  name: string;
  attribution?: string;
  installed: boolean;
  newer?: boolean;
}

export interface Campaign {
  id: string;
  name: string;
  roomCode: string;
}

export interface CampaignDetail {
  name: string;
  roomCode: string;
  systemId: string;
  /** The rulebook's name. */
  system: string;
  /** The notice that goes with the campaign's version of the rules. */
  attribution?: string | null;
  version: number;
  latest: number;
  /** False only for a campaign from before GM passwords, until the admin sets one. */
  hasPassword: boolean;
  /** The book's setting chapter: whether players may read it, can be kept from it, and keep a book without it. */
  setting: { open: boolean; known: boolean; book: boolean };
  /** Whether one is stored. */
  adventure: boolean;
  seats: { kind: "player" | "gm"; character: string | null; player: string; pin: boolean; held?: boolean }[];
  /** `premade`: imported from a sheet. */
  characters: { id: string; name: string; claimed: boolean; premade: boolean }[];
}

/** What may be shown of read sheets: the server keeps everything else. */
export interface SheetImport {
  id: string;
  characters: {
    index: number;
    name: string;
    matches: ImporterApi["schemas"]["NameMatch"][];
    warnings: ImporterApi["schemas"]["FieldWarning"][];
    /** The campaign has a character of this name. */
    exists?: boolean;
  }[];
}

export interface SheetChoice {
  character: number;
  kind: "ability" | "item";
  index: number;
  id: string;
}

/** An invite code that still works. The code itself is not kept. */
export interface Invite {
  id: string;
  expiresAt: string;
}

/** All that is told about a stored adventure: whoever uploads it may also play in it. */
export interface AdventureCounts {
  scenes: number;
  threats: number;
  tests: number;
  facts: number;
}

export type ReferenceProfile = ImporterApi["schemas"]["ReferenceProfileSummary"];
export type ReferenceKind = ReferenceProfile["kind"];

/** A setting book or rule variant: the name the admin gave it and how many sections were read. */
export interface ReferenceDocument {
  id: string;
  kind: ReferenceKind;
  name: string;
  sections: number;
}

/** The statuses with which the server refuses the file itself, which is then said at its field. */
export const fileRefused = (error: unknown): boolean =>
  error instanceof ApiError && [413, 415, 422].includes(error.status);

export class ApiError extends Error {
  constructor(
    /** 0 when the server did not answer at all. */
    readonly status: number,
    message: string,
    readonly problems: SeedProblem[] = [],
    readonly retryAfter: number | null = null,
  ) {
    super(message);
  }
}

interface Options {
  json?: unknown;
  form?: FormData;
  signal?: AbortSignal;
  headers?: Record<string, string>;
}

const NO_ANSWER = "The server does not answer.";

const SAID: Record<number, string> = {
  400: "The server could not use what was sent. Check it and try again.",
  404: "That no longer exists. It may have been deleted. Go back and reload the page.",
  413: "That is too large for the server.",
  429: "Too many attempts. Wait a minute, then try again.",
  500: "The server failed. Try again. If it keeps failing, read the server log.",
};

const singular: Record<string, string> = { entities: "stat block", entityTypes: "stat block type", ruleEntries: "rule entry", abilities: "ability" };
const words = (key: string): string => key.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();

/** A path such as "/pools/0/max" as "Pool 1, max". */
function place(path: string): string {
  const parts = path.split("/").slice(1);
  const said: string[] = [];
  for (let at = 0; at < parts.length; at++) {
    const [part = "", next = ""] = [parts[at], parts[at + 1]];
    if (/^\d+$/.test(next)) {
      said.push(`${singular[part] ?? words(part).replace(/s$/, "")} ${Number(next) + 1}`);
      at++;
    } else said.push(words(part));
  }
  const text = said.join(", ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** A fault of an uploaded profile, sent as "headings.0.font: Field required", in plain words. */
export function profileFault(line: string): string {
  const [, at, said] = /^([a-z_]+(?:\.\w+)*): (.*)$/.exec(line) ?? [];
  if (!at || !said) return line;
  if (at === "profile") return "The file must hold the profile as named sections.";
  const top = !at.includes(".");
  const where = top ? `"${at}"` : place(`/${at.replaceAll(".", "/")}`).replaceAll("_", " ");
  if (said === "Field required") return top ? `The section ${where} is missing.` : `${where} is missing.`;
  if (said === "Extra inputs are not permitted") return `${where} is not a part of a profile.`;
  const plain = said
    .replace(/^Value error, /, "")
    .replace(/^Input should be/, "should be")
    .replace(/^String should match pattern.*/, "is not written as expected");
  return `${where}: ${plain.replace(/\.$/, "")}.`;
}

/** The validator's own wording for the two faults an uploaded file most often has. */
function plainer(message: string): string {
  const said = message
    .replace(/(^|[ ;])\/ must be object/g, "$1The file must hold one JSON object")
    .replace(/(^|[ ;])\/ must NOT have additional properties/g, "$1The file has a property that is not part of a rulebook file");
  return said
    .replace(/(The file has a property that is not part of a rulebook file)(; \1)+/g, "$1")
    .replace(/(^|[ ;])(\/[\w/-]+) (?=must |is )/g, (_, before: string, path: string) => `${before}${place(path)}: `)
    .replace(/must have required property '(\w+)'/g, (_, key: string) => `${words(key)} is missing`)
    .replace(/must NOT have additional properties/g, "has a property that does not belong there")
    .replace(/must be integer/g, "must be a whole number")
    .replace(/must NOT have/g, "must not have");
}

function failure(status: number, text: string, retryAfter: string | null): ApiError {
  let body: { error?: string; problems?: SeedProblem[]; statusCode?: number } = {};
  try {
    body = JSON.parse(text) as typeof body;
  } catch {
    // A proxy answers with a page of its own.
  }
  // The framework's own errors carry only the name of the status code.
  const message = plainer((!body.statusCode && body.error) || SAID[status] || `The server answered ${status}.`);
  const wait = Number(retryAfter);
  return new ApiError(status, message, body.problems ?? [], wait > 0 ? wait : null);
}

export async function request<T = void>(method: string, path: string, { json, form, signal, headers }: Options = {}): Promise<T> {
  const init: RequestInit = { method };
  if (headers) init.headers = { ...headers };
  if (json !== undefined) {
    init.headers = { ...headers, "content-type": "application/json" };
    init.body = JSON.stringify(json);
  }
  if (form) init.body = form;
  if (signal) init.signal = signal;

  let response: Response;
  try {
    response = await fetch(path, init);
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ApiError(0, NO_ANSWER);
  }
  if (!response.ok) throw failure(response.status, await response.text(), response.headers.get("retry-after"));
  return (response.status === 204 ? undefined : await response.json()) as T;
}

/** `fetch` reports no upload progress, so the book is sent with XMLHttpRequest. */
function send<T>(
  path: string,
  form: FormData,
  signal: AbortSignal,
  progress: (share: number) => void,
  method = "POST",
): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    signal.addEventListener("abort", () => xhr.abort());
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) progress(event.loaded / event.total);
    };
    xhr.onabort = () => reject(signal.reason as Error);
    xhr.onerror = () => reject(new ApiError(0, NO_ANSWER));
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve(JSON.parse(xhr.responseText) as T);
      else reject(failure(xhr.status, xhr.responseText, xhr.getResponseHeader("retry-after")));
    };
    xhr.open(method, path);
    xhr.send(form);
  });
}

const job = (id: string) => `/api/admin/imports/${encodeURIComponent(id)}`;
const campaign = (id: string) => `/api/admin/campaigns/${encodeURIComponent(id)}`;
const entry = (id: string, { list, id: entryId }: Pick<ReviewEntry, "list" | "id">) =>
  `${job(id)}/entries/${list}/${encodeURIComponent(entryId)}`;

export const adminApi = {
  state: () => request<{ hasAdmin: boolean; signedIn: boolean }>("GET", "/api/admin/state"),
  setup: (code: string, password: string) => request("POST", "/api/admin/setup", { json: { code, password } }),
  signIn: (password: string) => request("POST", "/api/admin/login", { json: { password } }),
  signOut: () => request("POST", "/api/admin/logout"),
  changePassword: (current: string, password: string) =>
    request("POST", "/api/admin/password", { json: { current, password } }),
  invites: () => request<Invite[]>("GET", "/api/admin/invites"),
  revokeInvite: (id: string) => request("DELETE", `/api/admin/invites/${encodeURIComponent(id)}`),
  freeSeat: (id: string, seat: { character: string } | { gm: true }) =>
    request("POST", `${campaign(id)}/free`, { json: seat }),
  profiles: () => request<Profile[]>("GET", "/api/admin/import/profiles"),
  addProfile(file: File) {
    const form = new FormData();
    form.append("file", file);
    return request<Profile>("POST", "/api/admin/import/profiles", { form });
  },
  removeProfile: (id: string) => request("DELETE", `/api/admin/import/profiles/${encodeURIComponent(id)}`),
  bundledSystems: () => request<BundledSystem[]>("GET", "/api/admin/systems/bundled"),
  installBundled: (id: string) => request("POST", `/api/admin/systems/bundled/${encodeURIComponent(id)}`),
  uploadDefinition: (definition: unknown) => request("POST", "/api/admin/systems", { json: definition }),
  upload(profile: string, file: File, signal: AbortSignal, progress: (share: number) => void) {
    const form = new FormData();
    // The API reads only the fields that come before the file.
    form.append("profile", profile);
    form.append("file", file);
    return send<{ id: string }>("/api/admin/imports", form, signal, progress);
  },
  campaigns: () => request<Campaign[]>("GET", "/api/admin/campaigns"),
  campaign: (id: string) => request<CampaignDetail>("GET", campaign(id)),
  openSetting: (id: string, open: boolean) => request("PUT", `${campaign(id)}/setting`, { json: { open } }),
  renameCampaign: (id: string, name: string) => request("PUT", `${campaign(id)}/name`, { json: { name } }),
  updateCampaign: (id: string) => request("POST", `${campaign(id)}/update`),
  setGmPassword: (id: string, password: string) => request("PUT", `${campaign(id)}/password`, { json: { password } }),
  resetPin: (id: string, character: string) => request("POST", `${campaign(id)}/pin-reset`, { json: { character } }),
  removeCampaign: (id: string) => request("DELETE", campaign(id)),
  removeCharacter: (id: string, character: string) =>
    request("DELETE", `${campaign(id)}/characters/${encodeURIComponent(character)}`),
  async campaignDetails(): Promise<(CampaignDetail & { id: string })[]> {
    const list = await adminApi.campaigns();
    return Promise.all(list.map(async ({ id }) => ({ ...(await adminApi.campaign(id)), id })));
  },
  sheetProfiles: () => request<Profile[]>("GET", "/api/admin/sheet-profiles"),
  readSheets(campaignId: string, profile: string, file: File, signal: AbortSignal, progress: (share: number) => void) {
    const form = new FormData();
    form.append("profile", profile);
    form.append("file", file);
    const path = `/api/admin/campaigns/${encodeURIComponent(campaignId)}/characters/import`;
    return send<SheetImport>(path, form, signal, progress);
  },
  dropSheets: (id: string) => request("DELETE", `/api/admin/character-imports/${encodeURIComponent(id)}`),
  commitSheets: (id: string, choices: SheetChoice[], skip: number[]) =>
    request<{ added: string[] }>("POST", `/api/admin/character-imports/${encodeURIComponent(id)}/commit`, {
      json: { choices, skip },
    }),
  adventureProfiles: () => request<Profile[]>("GET", "/api/admin/adventure-profiles"),
  /** Undefined where the campaign has none. */
  adventure: (id: string) => request<AdventureCounts | undefined>("GET", `${campaign(id)}/adventure`),
  uploadAdventure(id: string, profile: string, file: File, signal: AbortSignal, progress: (share: number) => void) {
    const form = new FormData();
    form.append("profile", profile);
    form.append("file", file);
    return send<AdventureCounts>(`${campaign(id)}/adventure`, form, signal, progress);
  },
  removeAdventure: (id: string) => request("DELETE", `${campaign(id)}/adventure`),
  referenceProfiles: () => request<ReferenceProfile[]>("GET", "/api/admin/reference-profiles"),
  documents: (id: string) => request<ReferenceDocument[]>("GET", `${campaign(id)}/documents`),
  /** Without `replaced` the file becomes a new document. */
  uploadDocument(
    id: string,
    { profile, name, file, replaced }: { profile: string; name: string; file: File; replaced?: string | undefined },
    signal: AbortSignal,
    progress: (share: number) => void,
  ) {
    const form = new FormData();
    form.append("profile", profile);
    form.append("name", name);
    form.append("file", file);
    const path = `${campaign(id)}/documents`;
    return replaced
      ? send<ReferenceDocument>(`${path}/${encodeURIComponent(replaced)}`, form, signal, progress, "PUT")
      : send<ReferenceDocument>(path, form, signal, progress);
  },
  removeDocument: (id: string, document: string) =>
    request("DELETE", `${campaign(id)}/documents/${encodeURIComponent(document)}`),
  imports: () => request<ImportSummary[]>("GET", "/api/admin/imports"),
  remove: (id: string) => request("DELETE", job(id)),
  showPictures: (id: string, on: boolean) => request("PUT", `${job(id)}/public-pictures`, { json: { on } }),
  job: (id: string) => request<Job>("GET", job(id)),
  entries: (id: string) => request<ReviewEntry[]>("GET", `${job(id)}/entries`),
  pictureUrl: (id: string, picture: string) => `${job(id)}/pictures/${encodeURIComponent(picture)}`,
  removePicture: (id: string, picture: string) => request("DELETE", `${job(id)}/pictures/${encodeURIComponent(picture)}`),
  /** The one request that returns GM-only content. Call it only after the reviewer asked for it. */
  revealEntry: (id: string, target: ReviewEntry) =>
    request<ReviewEntry>("GET", `${entry(id, target)}?revealGm=true`),
  edit: (id: string, target: ReviewEntry, body: Record<string, unknown>) =>
    request("PUT", entry(id, target), { json: body }),
  setStatus: (id: string, target: ReviewEntry, status: ReviewStatus) =>
    request("POST", `${entry(id, target)}/status`, { json: { status } }),
  acceptHigh: (id: string) =>
    request<{ accepted: number; entries: { list: string; id: string }[] }>("POST", `${job(id)}/accept-high`),
  unaccept: (id: string, entries: { list: string; id: string }[]) =>
    request("POST", `${job(id)}/unaccept`, { json: { entries } }),
  acceptRest: (id: string) => request<{ accepted: number }>("POST", `${job(id)}/accept-rest`),
  acceptGmUnseen: (id: string) => request<{ accepted: number }>("POST", `${job(id)}/accept-gm-unseen`),
  createInvite: () => request<{ invite: string }>("POST", "/api/admin/invites", { json: {} }),
  seed: (id: string) => request<{ systemId: string; version: number }>("POST", `${job(id)}/seed`),
  /** The full file holds the GM chapters. Page numbers are the same in the copy for players. */
  bookUrl: (id: string, page: number, edition?: "players") =>
    `${job(id)}/book${edition ? `?edition=${edition}` : ""}#page=${page}`,
};
