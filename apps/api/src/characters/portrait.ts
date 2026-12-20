import { mkdir, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import multipart from "@fastify/multipart";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Db } from "../db/db.js";
import type { Viewer } from "../session/project.js";
import type { Sessions } from "../session/service.js";

const MAX_PORTRAIT = 2 * 1024 * 1024;
/** What a file starts with, per kind. The name a browser sends says nothing about the content. */
const KINDS = [
  { extension: "png", start: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) },
  { extension: "jpg", start: Buffer.from([0xff, 0xd8, 0xff]) },
];

type PictureKind = "portrait" | "draft-portrait";

export const pictureLimits = { fileSize: MAX_PORTRAIT, files: 1, fields: 0 };

/** Keeps an uploaded PNG or JPEG as a file of the campaign. Null when the upload is neither. */
export async function keepPicture(
  request: FastifyRequest,
  db: Db,
  dataDir: string,
  campaignId: string,
  kind: PictureKind,
): Promise<string | null> {
  const upload = await request.file();
  const content = await upload?.toBuffer();
  const type = content && KINDS.find((k) => content.subarray(0, k.start.length).equals(k.start));
  if (!content || !type) return null;
  const id = crypto.randomUUID();
  const path = join(dataDir, `${id}.${type.extension}`);
  await mkdir(dataDir, { recursive: true });
  await writeFile(path, content);
  await db.query(
    `INSERT INTO files (id, campaign_id, kind, name, path, sha256, audience)
     VALUES ($1, $2, $3, $4, $5, '', 'player')`,
    [id, campaignId, kind, `portrait.${type.extension}`, path],
  );
  return id;
}

export async function dropPicture(db: Db, id: string, campaignId: string, kind: PictureKind): Promise<void> {
  const old = await db.query<{ path: string }>(
    "DELETE FROM files WHERE id::text = $1 AND campaign_id = $2 AND kind = $3 RETURNING path",
    [id, campaignId, kind],
  );
  if (old.rows[0]) await unlink(old.rows[0].path).catch(() => undefined);
}

export interface PortraitOptions {
  db: Db;
  sessions: Sessions;
  dataDir: string;
  member: (request: FastifyRequest) => Promise<{ sessionId: string; campaignId: string; viewer: Viewer } | null>;
}

/** A player gives their character a picture, or the GM does. It becomes part of the public card. */
export async function registerPortraitUpload(app: FastifyInstance, { db, sessions, dataDir, member }: PortraitOptions) {
  await app.register(multipart, { limits: pictureLimits });

  app.post<{ Params: { character: string } }>(
    "/api/table/characters/:character/portrait",
    { schema: { params: { type: "object", properties: { character: { type: "string", format: "uuid" } } } } },
    async (request, reply) => {
      const who = await member(request);
      if (!who) return reply.code(401).send({ error: "Choose a character first." });
      const { character } = request.params;
      const view = await sessions.view(who.sessionId, who.viewer);
      const found = view.characters.find((c) => c.id === character);
      if (!found || (!found.mine && who.viewer.kind !== "gm")) return reply.code(404).send({ error: "Not found." });

      const id = await keepPicture(request, db, dataDir, who.campaignId, "portrait");
      if (!id) return reply.code(415).send({ error: "Choose a PNG or JPEG picture." });
      const portrait = `/api/table/portraits/${id}`;
      await sessions.system(who.sessionId, [{ type: "portrait-set", character, portrait }]);

      await dropPicture(db, found.portrait?.split("/").at(-1) ?? "", who.campaignId, "portrait");
      return { portrait };
    },
  );

  app.delete<{ Params: { character: string } }>(
    "/api/table/characters/:character/portrait",
    { schema: { params: { type: "object", properties: { character: { type: "string", format: "uuid" } } } } },
    async (request, reply) => {
      const who = await member(request);
      if (!who) return reply.code(401).send({ error: "Choose a character first." });
      const { character } = request.params;
      const view = await sessions.view(who.sessionId, who.viewer);
      const found = view.characters.find((c) => c.id === character);
      if (!found || (!found.mine && who.viewer.kind !== "gm")) return reply.code(404).send({ error: "Not found." });
      await sessions.system(who.sessionId, [{ type: "portrait-set", character, portrait: "" }]);
      await dropPicture(db, found.portrait?.split("/").at(-1) ?? "", who.campaignId, "portrait");
      return reply.code(204).send();
    },
  );
}
