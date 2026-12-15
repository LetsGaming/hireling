import { isDeepStrictEqual } from "node:util";
import { readdir, readFile } from "node:fs/promises";
import type { SystemDefinition } from "@hireling/shared";
import type { FastifyError, FastifyInstance, preHandlerAsyncHookHandler } from "fastify";
import type { Db } from "../db/db.js";
import { limitProblem, MAX_DEFINITION_BYTES } from "./inspect.js";
import { createSystemStore, InvalidDefinitionError } from "./store.js";

/** Definitions that ship with the app, so that a campaign can start without a book. */
const BUNDLED = new URL("../../definitions/", import.meta.url);
const SHOWN_PROBLEMS = 3;

async function bundled(): Promise<SystemDefinition[]> {
  const files = (await readdir(BUNDLED)).filter((name) => name.endsWith(".json")).sort();
  return Promise.all(files.map(async (name) => JSON.parse(await readFile(new URL(name, BUNDLED), "utf8"))));
}

export function registerSystemRoutes(
  app: FastifyInstance,
  { db, guard }: { db: Db; guard: preHandlerAsyncHookHandler },
): void {
  const systems = createSystemStore(db);
  const refused = "This is not a valid definition file.";

  app.setErrorHandler((error: FastifyError, _request, reply) => {
    if (error instanceof InvalidDefinitionError) {
      const more = error.errors.length - SHOWN_PROBLEMS;
      const shown = error.errors.slice(0, SHOWN_PROBLEMS).map((line) => line.slice(0, 200));
      const rest = more > 0 ? ` And ${more} more.` : "";
      return reply.code(422).send({ error: `${refused} ${shown.join("; ")}.${rest}` });
    }
    if (error.code === "FST_ERR_CTP_BODY_TOO_LARGE") {
      return reply.code(413).send({ error: "The file is too large. The limit is 10 MB." });
    }
    // The parser also refuses keys that would reach an object's prototype.
    if (error.statusCode === 400 || error.statusCode === 415) {
      return reply.code(error.statusCode).send({ error: "The file is not JSON that can be read." });
    }
    throw error;
  });

  // Checked before the body is read, so that nobody else can make the server take it in.
  const admin = { onRequest: guard };

  app.post("/api/admin/systems", { ...admin, bodyLimit: MAX_DEFINITION_BYTES, config: { checksText: true } }, async (request, reply) => {
    const problem = limitProblem(request.body);
    if (problem) return reply.code(422).send({ error: `${refused} It breaks a limit: ${problem}.` });
    return reply.code(201).send(await systems.save(request.body));
  });

  app.get("/api/admin/systems/bundled", admin, async () => {
    return Promise.all(
      (await bundled()).map(async (shipped) => {
        const stored = await systems.load(shipped.system.id);
        const { id, name, attribution } = shipped.system;
        // An upgrade may ship a newer definition than the one installed.
        return { id, name, attribution, installed: stored !== null, newer: stored !== null && !isDeepStrictEqual(stored, shipped) };
      }),
    );
  });

  app.post<{ Params: { id: string } }>("/api/admin/systems/bundled/:id", admin, async (request, reply) => {
    const found = (await bundled()).find(({ system }) => system.id === request.params.id);
    if (!found) return reply.code(404).send({ error: "Not found." });
    return reply.code(201).send(await systems.save(found));
  });
}
