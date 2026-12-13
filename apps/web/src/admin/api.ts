import type { ReviewEntry, ReviewStatus } from "./entries";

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
}

export interface Profile {
  id: string;
  name: string;
}

export interface ImportSummary {
  id: string;
  profile: string;
  /** As last seen: an unfinished import moves on only when its own progress is asked for. */
  status: Step["state"];
  createdAt: string;
}

export const MAX_BOOK_BYTES = 150 * 1024 * 1024;

export class ApiError extends Error {
  constructor(
    /** 0 when the server did not answer at all. */
    readonly status: number,
    message: string,
    readonly details: string[] = [],
    readonly retryAfter: number | null = null,
  ) {
    super(message);
  }
}

interface Options {
  json?: unknown;
  form?: FormData;
  signal?: AbortSignal;
}

async function request<T = void>(method: string, path: string, { json, form, signal }: Options = {}): Promise<T> {
  const init: RequestInit = { method };
  if (json !== undefined) {
    init.headers = { "content-type": "application/json" };
    init.body = JSON.stringify(json);
  }
  if (form) init.body = form;
  if (signal) init.signal = signal;

  let response: Response;
  try {
    response = await fetch(path, init);
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ApiError(0, "The server does not answer.");
  }
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as {
      error?: string;
      details?: string[];
      statusCode?: number;
    };
    // The framework's own errors carry only the name of the status code.
    const message = (!body.statusCode && body.error) || `The server answered ${response.status}.`;
    const wait = Number(response.headers.get("retry-after"));
    throw new ApiError(response.status, message, body.details ?? [], wait > 0 ? wait : null);
  }
  return (response.status === 204 ? undefined : await response.json()) as T;
}

const job = (id: string) => `/api/admin/imports/${encodeURIComponent(id)}`;
const entry = (id: string, { list, id: entryId }: Pick<ReviewEntry, "list" | "id">) =>
  `${job(id)}/entries/${list}/${encodeURIComponent(entryId)}`;

export const adminApi = {
  state: () => request<{ hasAdmin: boolean; signedIn: boolean }>("GET", "/api/admin/state"),
  setup: (code: string, password: string) => request("POST", "/api/admin/setup", { json: { code, password } }),
  signIn: (password: string) => request("POST", "/api/admin/login", { json: { password } }),
  signOut: () => request("POST", "/api/admin/logout"),
  profiles: () => request<Profile[]>("GET", "/api/admin/import/profiles"),
  upload(profile: string, file: File, signal: AbortSignal) {
    const form = new FormData();
    // The API reads only the fields that come before the file.
    form.append("profile", profile);
    form.append("file", file);
    return request<{ id: string }>("POST", "/api/admin/imports", { form, signal });
  },
  imports: () => request<ImportSummary[]>("GET", "/api/admin/imports"),
  remove: (id: string) => request("DELETE", job(id)),
  job: (id: string) => request<Job>("GET", job(id)),
  entries: (id: string) => request<ReviewEntry[]>("GET", `${job(id)}/entries`),
  /** The one request that returns GM-only content. Call it only after the reviewer asked for it. */
  revealEntry: (id: string, target: ReviewEntry) =>
    request<ReviewEntry>("GET", `${entry(id, target)}?revealGm=true`),
  edit: (id: string, target: ReviewEntry, body: Record<string, unknown>) =>
    request("PUT", entry(id, target), { json: body }),
  setStatus: (id: string, target: ReviewEntry, status: ReviewStatus) =>
    request("POST", `${entry(id, target)}/status`, { json: { status } }),
  acceptHigh: (id: string) => request<{ accepted: number }>("POST", `${job(id)}/accept-high`),
  acceptGmUnseen: (id: string) => request<{ accepted: number }>("POST", `${job(id)}/accept-gm-unseen`),
  seed: (id: string) => request<{ systemId: string; version: number }>("POST", `${job(id)}/seed`),
  bookUrl: (id: string, page: number) => `${job(id)}/book#page=${page}`,
};
