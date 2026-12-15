import { createWriteStream } from "node:fs";
import { mkdir, open, rm } from "node:fs/promises";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import type { MultipartFile } from "@fastify/multipart";
import type { FastifyRequest } from "fastify";

export const MAX_UPLOAD_BYTES = 150 * 1024 * 1024;

/** The sender has gone, so nothing may be stored for them: they were told it was cancelled. */
export const abandoned = (request: FastifyRequest): boolean => request.raw.socket.destroyed === true;

export type Received<T> = { ok: true; value: T } | { ok: false; status: number; error: string };

/** Holds an uploaded PDF on disk only as long as it is being read. */
export async function readingPdf<T>(
  upload: MultipartFile,
  dataDir: string,
  read: (path: string) => Promise<T>,
): Promise<Received<T>> {
  await mkdir(dataDir, { recursive: true });
  const path = join(dataDir, `${crypto.randomUUID()}.pdf`);
  try {
    await pipeline(upload.file, createWriteStream(path));
    if (upload.file.truncated) return { ok: false, status: 413, error: "The file is too large." };
    const head = Buffer.alloc(5);
    const file = await open(path);
    await file.read(head, 0, 5, 0).finally(() => file.close());
    if (head.toString() !== "%PDF-") return { ok: false, status: 415, error: "The file is not a PDF." };
    return { ok: true, value: await read(path) };
  } finally {
    await rm(path, { force: true });
  }
}
