import { createWriteStream, openAsBlob } from "node:fs";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream } from "node:stream/web";
import type { ImporterApi } from "@hireling/shared";

export type ImportJob = ImporterApi["schemas"]["Job"];
export type ImportDraft = ImporterApi["schemas"]["Draft"];
export type ImportProfile = ImporterApi["schemas"]["Profile"];
export type SheetImport = ImporterApi["schemas"]["SheetImport"];

export interface Importer {
  profiles(): Promise<ImportProfile[]>;
  sheetProfiles(): Promise<ImportProfile[]>;
  sheets(path: string, definition: unknown, profile: string): Promise<SheetImport>;
  adventureProfiles(): Promise<ImportProfile[]>;
  adventure(path: string, profile: string): Promise<ImporterApi["schemas"]["Adventure"]>;
  referenceProfiles(): Promise<ImporterApi["schemas"]["ReferenceProfileSummary"][]>;
  reference(path: string, profile: string): Promise<ImporterApi["schemas"]["Reference"]>;
  /** `own` is the text of an uploaded profile, which the importer does not keep. */
  createJob(path: string, profile: string, own?: string): Promise<ImportJob>;
  checkProfile(content: Buffer): Promise<ImportProfile>;
  job(id: string): Promise<ImportJob>;
  draft(id: string): Promise<ImportDraft>;
  remove(id: string): Promise<void>;
  /** Saves the copy without GM-only pages. False when the book has no page for players. */
  playerEdition(id: string, target: string): Promise<boolean>;
  /** The same copy without the setting chapter too. False when there is none. */
  playerEditionWithoutSetting(id: string, target: string): Promise<boolean>;
  /** Saves one of the draft's pictures. False when the importer has none of this number. */
  picture(id: string, number: number, target: string): Promise<boolean>;
}

export class ImporterError extends Error {
  constructor(readonly status: number) {
    super(status === 0 ? "The importer is not running. Start it, then try again." : `The importer answered ${status}.`);
  }
}

/** What the importer says is wrong with an uploaded profile, one line for each fault. */
export class ProfileRejectedError extends Error {
  constructor(readonly problems: string[]) {
    super("The importer cannot use this profile.");
  }
}

/** A status of 0 means that nothing answered. */
async function reach(url: URL, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch {
    throw new ImporterError(0);
  }
}

export function httpImporter(baseUrl: string): Importer {
  async function call<T>(path: string, init?: RequestInit): Promise<T> {
    const response = await reach(new URL(path, baseUrl), init);
    if (!response.ok) throw new ImporterError(response.status);
    return (response.status === 204 ? undefined : await response.json()) as T;
  }

  async function download(path: string, target: string): Promise<boolean> {
    const response = await reach(new URL(path, baseUrl));
    if (response.status === 404) return false;
    if (!response.ok || !response.body) throw new ImporterError(response.status);
    await pipeline(Readable.fromWeb(response.body as ReadableStream), createWriteStream(target));
    return true;
  }

  return {
    profiles: () => call("/profiles"),
    sheetProfiles: () => call("/sheet-profiles"),
    adventureProfiles: () => call("/adventure-profiles"),
    async adventure(path, profile) {
      const form = new FormData();
      form.set("profile", profile);
      form.set("file", await openAsBlob(path, { type: "application/pdf" }), "adventure.pdf");
      return call("/adventures", { method: "POST", body: form });
    },
    referenceProfiles: () => call("/reference-profiles"),
    async reference(path, profile) {
      const form = new FormData();
      form.set("profile", profile);
      form.set("file", await openAsBlob(path, { type: "application/pdf" }), "reference.pdf");
      return call("/references", { method: "POST", body: form });
    },
    async sheets(path, definition, profile) {
      const form = new FormData();
      form.set("profile", profile);
      form.set("definition", new Blob([JSON.stringify(definition)], { type: "application/json" }), "definition.json");
      form.set("file", await openAsBlob(path, { type: "application/pdf" }), "sheets.pdf");
      return call("/sheets", { method: "POST", body: form });
    },
    async checkProfile(content) {
      const form = new FormData();
      form.set("file", new Blob([new Uint8Array(content)]), "profile.yaml");
      const response = await reach(new URL("/profiles/check", baseUrl), { method: "POST", body: form });
      if (response.status === 422) {
        const { detail } = (await response.json()) as { detail: string[] };
        throw new ProfileRejectedError(detail);
      }
      if (!response.ok) throw new ImporterError(response.status);
      return (await response.json()) as ImportProfile;
    },
    async createJob(path, profile, own) {
      const form = new FormData();
      if (own === undefined) form.set("profile", profile);
      else form.set("profile_file", new Blob([own]), "profile.yaml");
      // A fixed name: the uploader's file name never reaches the importer.
      form.set("file", await openAsBlob(path, { type: "application/pdf" }), "book.pdf");
      return call("/jobs", { method: "POST", body: form });
    },
    job: (id) => call(`/jobs/${encodeURIComponent(id)}`),
    draft: (id) => call(`/jobs/${encodeURIComponent(id)}/draft`),
    remove: (id) => call(`/jobs/${encodeURIComponent(id)}`, { method: "DELETE" }),
    playerEdition: (id, target) => download(`/jobs/${encodeURIComponent(id)}/player-edition`, target),
    playerEditionWithoutSetting: (id, target) =>
      download(`/jobs/${encodeURIComponent(id)}/player-edition-without-setting`, target),
    picture: (id, number, target) => download(`/jobs/${encodeURIComponent(id)}/pictures/${number}`, target),
  };
}
