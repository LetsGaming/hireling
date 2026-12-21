/**
 * The pictures of a book, files of the instance. This module only finds them; whether someone may
 * see one is the visibility of the entry it stands in, which every caller checks.
 */
import { createReadStream } from "node:fs";
import { access } from "node:fs/promises";
import { join } from "node:path";
import type { FastifyReply } from "fastify";
import type { Db } from "../db/db.js";

export interface Picture {
  id: string;
  width: number;
  height: number;
}

export interface Placed {
  job: string;
  entry: string;
}

/** Matches the files of this module alone among all that an instance stores. */
export const PICTURE_FILE = /^([0-9a-f-]{36})\.([0-9a-f-]{36})\.picture\.jpg$/;

export const pictureFile = (dataDir: string, job: string, id: string): string => join(dataDir, `${job}.${id}.picture.jpg`);

export const pictureParams = {
  type: "object",
  properties: { picture: { type: "string", format: "uuid" } },
} as const;

/** One book stands behind a saved version, so these join a version to its own pictures and no others. */
const OF_CAMPAIGN = `book_pictures p
  JOIN seeds s ON s.job_id = p.job_id
  JOIN campaigns c ON c.system_id = s.system_id AND c.definition_version = s.version AND c.id = $1`;
/** Outside a campaign only a book whose licence allows it shows its pictures. */
const OF_LIBRARY = `book_pictures p
  JOIN seeds s ON s.job_id = p.job_id AND s.system_id = $1 AND s.version = $2
  JOIN import_jobs j ON j.id = p.job_id AND j.public_images`;

async function listed(db: Db, from: string, params: unknown[]): Promise<Picture[]> {
  const { rows } = await db.query<Picture>(
    `SELECT p.id, p.width, p.height FROM ${from} WHERE p.entry = $${params.length} ORDER BY p.number`,
    params,
  );
  return rows;
}

async function placed(db: Db, from: string, params: unknown[]): Promise<Placed | null> {
  const { rows } = await db.query<Placed>(
    `SELECT p.job_id::text AS job, p.entry FROM ${from} WHERE p.id::text = $${params.length}`,
    params,
  );
  return rows[0] ?? null;
}

export const campaignPictures = (db: Db, campaign: string, entry: string) => listed(db, OF_CAMPAIGN, [campaign, entry]);
export const campaignPicture = (db: Db, campaign: string, id: string) => placed(db, OF_CAMPAIGN, [campaign, id]);
export const libraryPictures = (db: Db, system: string, version: number, entry: string) =>
  listed(db, OF_LIBRARY, [system, version, entry]);
export const libraryPicture = (db: Db, system: string, version: number, id: string) =>
  placed(db, OF_LIBRARY, [system, version, id]);

/** Not kept by the browser: who may see it can change. */
export async function sendPicture(reply: FastifyReply, dataDir: string, job: string, id: string) {
  const file = pictureFile(dataDir, job, id);
  if (!(await access(file).then(() => true, () => false))) return reply.code(404).send({ error: "Not found." });
  return reply.type("image/jpeg").header("cache-control", "private, no-store").send(createReadStream(file));
}
