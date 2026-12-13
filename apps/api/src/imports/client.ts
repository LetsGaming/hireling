import { openAsBlob } from "node:fs";
import type { ImporterApi } from "@hireling/shared";

export type ImportJob = ImporterApi["schemas"]["Job"];
export type ImportDraft = ImporterApi["schemas"]["Draft"];
export type ImportProfile = ImporterApi["schemas"]["Profile"];

export interface Importer {
  profiles(): Promise<ImportProfile[]>;
  createJob(path: string, profile: string): Promise<ImportJob>;
  job(id: string): Promise<ImportJob>;
  draft(id: string): Promise<ImportDraft>;
  remove(id: string): Promise<void>;
}

export class ImporterError extends Error {
  constructor(readonly status: number) {
    super(`The importer answered ${status}.`);
  }
}

export function httpImporter(baseUrl: string): Importer {
  async function call<T>(path: string, init?: RequestInit): Promise<T> {
    const response = await fetch(new URL(path, baseUrl), init);
    if (!response.ok) throw new ImporterError(response.status);
    return (response.status === 204 ? undefined : await response.json()) as T;
  }

  return {
    profiles: () => call("/profiles"),
    async createJob(path, profile) {
      const form = new FormData();
      form.set("profile", profile);
      // A fixed name: the uploader's file name never reaches the importer.
      form.set("file", await openAsBlob(path, { type: "application/pdf" }), "book.pdf");
      return call("/jobs", { method: "POST", body: form });
    },
    job: (id) => call(`/jobs/${encodeURIComponent(id)}`),
    draft: (id) => call(`/jobs/${encodeURIComponent(id)}/draft`),
    remove: (id) => call(`/jobs/${encodeURIComponent(id)}`, { method: "DELETE" }),
  };
}
