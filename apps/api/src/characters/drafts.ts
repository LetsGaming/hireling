import { createReadStream } from "node:fs";
import multipart from "@fastify/multipart";
import {
  type CharacterData,
  type CharacterDraft,
  type CharacterDraftChange,
  DRAFT_CAMPAIGN_HEADER,
  type SystemDefinition,
} from "@hireling/shared";
import type { FastifyBaseLogger, FastifyInstance, FastifyReply, FastifyRequest, preHandlerHookHandler } from "fastify";
import type { Db } from "../db/db.js";
import { MAX_ENTRIES, MAX_SECTIONS } from "../session/commands.js";
import type { Sessions } from "../session/service.js";
import { STRICT } from "../table/routes.js";
import { type Device, TableError, type Tables } from "../table/store.js";
import { dropPicture, keepPicture, pictureLimits } from "./portrait.js";

/** The limits of the sheet commands, which change the same parts once the character exists. */
const SHORT = { type: "string", minLength: 1, maxLength: 120, pattern: "\\S" } as const;
const ID = { type: "string", minLength: 1, maxLength: 80 } as const;
const MAX_NOTE = 2000;
const SCORE = { type: "integer", minimum: 0, maximum: 999 } as const;
const MAXIMUM = { type: "integer", minimum: 1, maximum: 999 } as const;
const OWN_ID = /^own-[a-z0-9-]{1,60}$/i;

const object = (required: string[], properties: Record<string, unknown>) =>
  ({ type: "object", additionalProperties: false, required, properties }) as const;
const map = (values: object) => ({ type: "object", maxProperties: 100, additionalProperties: values }) as const;
const list = (items: object, maxItems = MAX_ENTRIES) => ({ type: "array", maxItems, items }) as const;

const CHANGE = object(["name"], {
  name: SHORT,
  preset: { type: "string", maxLength: 80 },
  // One type list, not a choice of schemas: trying one after the other would convert the value.
  fields: map({ type: ["string", "array"], maxLength: 120, maxItems: 20, items: SHORT }),
  intro: { type: "string", maxLength: 4000 },
  attributes: map(SCORE),
  skills: map(SCORE),
  derived: map(SCORE),
  own: list(object(["kind", "label", "value"], { id: ID, kind: { enum: ["attribute", "skill"] }, label: SHORT, value: SCORE })),
  // A rulebook's own words may be longer than what can be typed; `checked` holds typed ones to the limit.
  abilities: list(object(["label"], { id: ID, label: SHORT, text: { type: "string", maxLength: 20_000 } })),
  items: list(object(["label"], { id: ID, label: SHORT, note: { type: "string", maxLength: MAX_NOTE } })),
  background: list(
    object(["heading", "text"], {
      heading: SHORT,
      text: { type: "string", maxLength: 4000 },
      choices: list(object(["text", "kept"], { text: { ...SHORT, maxLength: 1000 }, kept: { type: "boolean" } }), 20),
      choose: { type: "integer", minimum: 0, maximum: 20 },
      most: { type: "integer", minimum: 1, maximum: 20 },
    }),
    MAX_SECTIONS,
  ),
  // `value` is taken so that a saved pool can be sent back; a character starts where the definition says.
  pools: map(object(["max"], { max: MAXIMUM, value: { type: "integer" }, label: SHORT })),
});

/** The parts a change names, with every id one the system has, or one of the sheet's own. */
function checked(change: CharacterDraftChange, definition: SystemDefinition): Partial<CharacterDraft> {
  const refuse = (): never => {
    throw new TableError("invalid");
  };
  const within = (held: object | undefined, ids: { id: string }[]) => {
    if (Object.keys(held ?? {}).some((id) => !ids.some((known) => known.id === id))) refuse();
  };
  within(change.fields, definition.cardFields.filter((f) => f.kind === "text" || f.kind === "list"));
  within(change.attributes, definition.attributes);
  within(change.skills, definition.skills);
  within(change.derived, (definition.derived ?? []).filter((d) => d.pool === undefined));
  for (const entries of [change.own, change.abilities, change.items]) {
    const ids = (entries ?? []).flatMap(({ id }) => id ?? []);
    if (new Set(ids).size < ids.length) refuse();
  }

  const { fields, abilities, items, own, pools, background, ...plain } = change;
  // Which preset applies is `save`'s to decide.
  delete plain.preset;
  return {
    ...plain,
    ...(background
      ? {
          // As on the sheet: the text of a block with options is what is kept of them.
          background: background.map((section) =>
            section.choices
              ? { ...section, text: section.choices.filter((c) => c.kept).map((c) => c.text).join("\n") }
              : section,
          ),
        }
      : {}),
    ...(fields ? { fields: Object.fromEntries(Object.entries(fields).filter(([, value]) => value.length > 0)) } : {}),
    ...(abilities
      ? {
          abilities: abilities.map(({ id, label, text }) => {
            const known = definition.abilities.find((a) => a.id === id);
            if (id !== undefined && !known && !id.startsWith("free-")) refuse();
            if (text !== undefined && text.length > MAX_NOTE && text !== known?.text) refuse();
            return { id: id ?? `free-${crypto.randomUUID()}`, label, ...(text ? { text } : {}) };
          }),
        }
      : {}),
    ...(items
      ? {
          items: items.map((item) => {
            const { id } = item;
            if (id !== undefined && !id.startsWith("free-") && !definition.items.some((i) => i.id === id)) refuse();
            return item;
          }),
        }
      : {}),
    ...(own
      ? {
          own: own.map(({ id = `own-${crypto.randomUUID()}`, ...entry }) =>
            OWN_ID.test(id) ? { id, ...entry } : refuse(),
          ),
        }
      : {}),
    ...(pools
      ? {
          pools: Object.fromEntries(
            Object.entries(pools).map(([id, { max, label }]) => {
              const pool = definition.pools.find((p) => p.id === id && p.scope === "entity");
              if (pool) {
                const start = pool.start ?? (pool.role === "harm" ? "empty" : "full");
                return [id, { value: start === "empty" ? 0 : max, max }];
              }
              return OWN_ID.test(id) && label ? [id, { value: max, max, label }] : refuse();
            }),
          ),
        }
      : {}),
  };
}

/** What a sheet must hold for the views to read it. */
const emptySheet = () => ({ fields: {}, attributes: {}, abilities: [], items: [], background: [], pools: {} });

interface Row {
  body: CharacterDraft;
  portrait_id: string | null;
}

/** Drafts live outside the record of play, each under its campaign and its phone alone. */
function createDrafts(db: Db, tables: Tables) {
  const at = "campaign_id = $1 AND phone_hash = $2";

  async function stored(campaignId: string, owner: string): Promise<Row | undefined> {
    const { rows } = await db.query<Row>(`SELECT body, portrait_id FROM character_drafts WHERE ${at}`, [
      campaignId,
      owner,
    ]);
    return rows[0];
  }

  async function find(campaignId: string, owner: string): Promise<Row> {
    const found = await stored(campaignId, owner);
    if (!found) throw new TableError("not-found");
    return found;
  }

  /** Removes the draft and hands it to the caller; only one of two requests gets it. */
  async function take(campaignId: string, owner: string): Promise<Row> {
    const { rows } = await db.query<Row>(`DELETE FROM character_drafts WHERE ${at} RETURNING body, portrait_id`, [
      campaignId,
      owner,
    ]);
    if (!rows[0]) throw new TableError("not-found");
    return rows[0];
  }

  /** The card fields a preset fills in, or none once it can no longer be picked. */
  async function filledBy(campaignId: string, name: string, preset: string | undefined): Promise<CharacterData["fields"]> {
    if (preset === undefined) return {};
    try {
      return (await tables.newCharacterData(campaignId, { name, pools: {}, preset })).fields;
    } catch (error) {
      if (error instanceof TableError && error.reason === "not-found") return {};
      throw error;
    }
  }

  async function save(campaignId: string, owner: string, change: CharacterDraftChange): Promise<Row> {
    const sent = checked(change, await tables.openDefinition(campaignId));
    const before = (await stored(campaignId, owner))?.body;
    const preset = change.preset === undefined ? before?.preset : change.preset || undefined;
    const refilled = !before || preset !== before.preset;
    const fresh = refilled
      ? await tables.newCharacterData(campaignId, {
          name: change.name,
          pools: {},
          ...(preset !== undefined ? { preset } : {}),
        })
      : undefined;
    const patch: Partial<CharacterDraft> = {
      ...(fresh && preset !== undefined
        ? { attributes: fresh.attributes, abilities: fresh.abilities, pools: fresh.pools }
        : {}),
      ...sent,
      ...(preset !== undefined ? { preset } : {}),
    };
    if (fresh && before) {
      const { attributes, abilities, pools } = fresh;
      const old = await filledBy(campaignId, change.name, before.preset);
      // What the old preset filled goes with it; what the user wrote over it stays.
      const written = Object.entries(sent.fields ?? before.fields).filter(
        ([id, value]) => JSON.stringify(value) !== JSON.stringify(old[id]),
      );
      Object.assign(patch, { attributes, abilities, pools, ...sent });
      patch.fields = { ...fresh.fields, ...Object.fromEntries(written) };
    }
    const cleared = [...(preset === undefined ? ["preset"] : []), ...(patch.intro === "" ? ["intro"] : [])];
    const values = [campaignId, owner, JSON.stringify(patch), cleared];
    // A draft that was there when the save began only changes: once Done or discard took it, nothing
    // brings it back. A new one starts as a whole sheet.
    const { rows } = before
      ? await db.query<Row>(
          `UPDATE character_drafts SET body = (body || $3::jsonb) - $4::text[] WHERE ${at}
           RETURNING body, portrait_id`,
          values,
        )
      : await db.query<Row>(
          `INSERT INTO character_drafts (campaign_id, phone_hash, body) VALUES ($1, $2, $5::jsonb - $4::text[])
           ON CONFLICT (campaign_id, phone_hash) DO UPDATE SET body = (character_drafts.body || $3::jsonb) - $4::text[]
           RETURNING body, portrait_id`,
          [...values, JSON.stringify({ ...fresh, ...patch })],
        );
    if (!rows[0]) throw new TableError("not-found");
    return rows[0];
  }

  async function discard(campaignId: string, owner: string): Promise<void> {
    const { portrait_id } = await take(campaignId, owner);
    await dropPicture(db, portrait_id ?? "", campaignId, "draft-portrait");
  }

  /** The draft's picture becomes `picture`, and the one before is removed. False without a draft. */
  async function setPicture(campaignId: string, owner: string, picture: string | null): Promise<boolean> {
    const { rows } = await db.query<{ before: string | null }>(
      `WITH old AS (SELECT portrait_id FROM character_drafts WHERE ${at} FOR UPDATE)
       UPDATE character_drafts SET portrait_id = $3 FROM old WHERE ${at} RETURNING old.portrait_id AS before`,
      [campaignId, owner, picture],
    );
    if (!rows[0]) return false;
    await dropPicture(db, rows[0].before ?? "", campaignId, "draft-portrait");
    return true;
  }

  async function picturePath(campaignId: string, owner: string): Promise<string> {
    const { rows } = await db.query<{ path: string }>(
      `SELECT f.path FROM character_drafts d JOIN files f ON f.id = d.portrait_id
       WHERE d.campaign_id = $1 AND d.phone_hash = $2`,
      [campaignId, owner],
    );
    if (!rows[0]) throw new TableError("not-found");
    return rows[0].path;
  }

  async function wasAdded(id: string): Promise<boolean> {
    const found = await db.query("SELECT 1 FROM events WHERE type = 'character-added' AND payload->>'id' = $1", [id]);
    return found.rows.length > 0;
  }

  /**
   * Turns the draft into a character through `add`. The draft comes back when no character came of it;
   * a failure after that is only reported to the log.
   */
  async function finish(
    campaignId: string,
    owner: string,
    log: FastifyBaseLogger,
    add: (id: string, data: CharacterData) => Promise<unknown>,
  ): Promise<string> {
    const found = await take(campaignId, owner);
    const id = crypto.randomUUID();
    const data = { ...emptySheet(), ...found.body };
    delete data.preset;
    const picture = found.portrait_id;
    const file = (kind: string) => db.query("UPDATE files SET kind = $2 WHERE id = $1", [picture, kind]);
    try {
      // Before the character is announced, so that no phone asks for a picture that is not there yet.
      if (picture) await file("portrait");
      await add(id, { ...data, ...(picture ? { portrait: `/api/table/portraits/${picture}` } : {}), origin: "entered" });
    } catch (error) {
      if (await wasAdded(id)) {
        log.error(error, "the character was added, but what follows failed");
        return id;
      }
      if (picture) await file("draft-portrait");
      const back = await db.query(
        `INSERT INTO character_drafts (campaign_id, phone_hash, body, portrait_id) VALUES ($1, $2, $3::jsonb, $4)
         ON CONFLICT DO NOTHING RETURNING 1`,
        [campaignId, owner, JSON.stringify(found.body), picture],
      );
      // A newer draft has taken its place, so nothing names the picture any more.
      if (back.rows.length === 0) await dropPicture(db, picture ?? "", campaignId, "draft-portrait");
      throw error;
    }
    return id;
  }

  return { find, save, discard, setPicture, picturePath, finish };
}

export interface DraftRouteOptions {
  db: Db;
  sessions: Sessions;
  tables: Tables;
  dataDir?: string | undefined;
  /** For whoever may manage the campaign in the URL. */
  manageGuard: preHandlerHookHandler;
  seated: (request: FastifyRequest, reply: FastifyReply) => Promise<Device | null>;
  draftOwner: (
    request: FastifyRequest,
    reply: FastifyReply,
    campaignId: string,
  ) => Promise<{ owner: string; remember: () => Promise<void> }>;
}

/** The campaign and phone a draft request is about. */
interface Whose {
  campaignId: string;
  owner: string;
  base: string;
  remember: () => Promise<void>;
}

interface Way {
  base: string;
  guard: preHandlerHookHandler | undefined;
  /** Null when the request has been answered already. */
  whose: (request: FastifyRequest, reply: FastifyReply) => Promise<Whose | null>;
}

/**
 * The same draft is reached two ways: at the table, where Done puts the character in the sender's
 * seat, and from the campaign page, where Done leaves it for a player to pick.
 */
export function registerDraftRoutes(app: FastifyInstance, options: DraftRouteOptions): void {
  const { db, sessions, tables, dataDir, manageGuard, seated, draftOwner } = options;
  const drafts = createDrafts(db, tables);

  /**
   * A table request acts on whatever campaign the phone is on. One made for another, as after a switch in
   * another tab, is refused before it reads or writes anything. A picture's address names it in the query.
   */
  async function onCampaign(request: FastifyRequest, reply: FastifyReply): Promise<Device | null> {
    const device = await seated(request, reply);
    if (!device) return null;
    const meant = request.headers[DRAFT_CAMPAIGN_HEADER] ?? (request.query as { campaign?: string }).campaign;
    if (meant === undefined || meant === device.campaignId) return device;
    await reply.code(409).send({ error: "This phone is on another campaign now. Switch back to go on." });
    return null;
  }

  const atTable: Way = {
    base: "/api/table/draft",
    guard: undefined,
    whose: async (request, reply) => {
      const device = await onCampaign(request, reply);
      if (!device) return null;
      const { campaignId } = device;
      return { campaignId, base: "/api/table/draft", ...(await draftOwner(request, reply, campaignId)) };
    },
  };
  const fromCampaignPage: Way = {
    base: "/api/admin/campaigns/:id/draft",
    guard: manageGuard,
    whose: async (request, reply) => {
      const { id } = request.params as { id: string };
      // Answers "not found" for a campaign that is not there.
      await tables.currentSession(id);
      return { campaignId: id, base: `/api/admin/campaigns/${id}/draft`, ...(await draftOwner(request, reply, id)) };
    },
  };
  const ways = [atTable, fromCampaignPage];

  const params = { type: "object", properties: { id: { type: "string", format: "uuid" } } };
  const guarded = ({ guard }: Way) => ({ schema: { params }, ...(guard ? { onRequest: guard } : {}) });

  /** Named per picture, so that a new one is not taken for the one already shown. */
  const pictureUrl = ({ base, campaignId }: Whose, id: string): string =>
    `${base}/portrait?v=${id}${base === atTable.base ? `&campaign=${campaignId}` : ""}`;

  const view = (who: Whose, { body, portrait_id }: Row): CharacterDraft => ({
    ...body,
    ...(portrait_id ? { portrait: pictureUrl(who, portrait_id) } : {}),
  });

  // The table's own definition answers for the campaign a phone is on, which this one need not be.
  app.get(`${fromCampaignPage.base}/definition`, guarded(fromCampaignPage), async (request) =>
    tables.draftDefinition((request.params as { id: string }).id),
  );

  for (const way of ways) {
    app.get(way.base, guarded(way), async (request, reply) => {
      const who = await way.whose(request, reply);
      return who ? view(who, await drafts.find(who.campaignId, who.owner)) : reply;
    });

    app.put<{ Body: CharacterDraftChange }>(
      way.base,
      { ...guarded(way), schema: { params, body: CHANGE } },
      async (request, reply) => {
        const who = await way.whose(request, reply);
        if (!who) return reply;
        const saved = await drafts.save(who.campaignId, who.owner, request.body);
        await who.remember();
        return view(who, saved);
      },
    );

    app.delete(way.base, guarded(way), async (request, reply) => {
      const who = await way.whose(request, reply);
      if (!who) return reply;
      await drafts.discard(who.campaignId, who.owner);
      return reply.code(204).send();
    });
  }

  app.post<{ Body: { playerName: string; pin?: string } }>(
    "/api/table/draft/done",
    {
      ...STRICT,
      schema: {
        body: object(["playerName"], {
          playerName: { type: "string", minLength: 1, maxLength: 60, pattern: "\\S" },
          pin: { type: "string", minLength: 6, maxLength: 20, pattern: "\\S" },
        }),
      },
    },
    async (request, reply) => {
      const device = await onCampaign(request, reply);
      if (!device) return reply;
      const { owner } = await draftOwner(request, reply, device.campaignId);
      const { playerName, pin } = request.body;
      const id = await drafts.finish(device.campaignId, owner, request.log, (character, data) =>
        tables.claim(device, playerName, pin === undefined ? {} : { pin }, false, { id: character, data }),
      );
      return reply.code(201).send({ id });
    },
  );

  app.post(`${fromCampaignPage.base}/done`, guarded(fromCampaignPage), async (request, reply) => {
    const who = await fromCampaignPage.whose(request, reply);
    if (!who) return reply;
    const session = await tables.currentSession(who.campaignId);
    const id = await drafts.finish(who.campaignId, who.owner, request.log, (id, data) =>
      sessions.system(session, [{ type: "character-added", id, seat: null, data }]),
    );
    return reply.code(201).send({ id });
  });

  if (!dataDir) return;
  void app.register(async (scope) => {
    await scope.register(multipart, { limits: pictureLimits });
    for (const way of ways) {
      scope.get(`${way.base}/portrait`, guarded(way), async (request, reply) => {
        const who = await way.whose(request, reply);
        if (!who) return reply;
        const path = await drafts.picturePath(who.campaignId, who.owner);
        return reply
          .type(path.endsWith(".jpg") ? "image/jpeg" : "image/png")
          .header("x-content-type-options", "nosniff")
          .send(createReadStream(path));
      });

      scope.post(`${way.base}/portrait`, guarded(way), async (request, reply) => {
        const who = await way.whose(request, reply);
        if (!who) return reply;
        // Nothing is written for a phone that has no draft to hold it.
        await drafts.find(who.campaignId, who.owner);
        const picture = await keepPicture(request, db, dataDir, who.campaignId, "draft-portrait");
        if (!picture) return reply.code(415).send({ error: "Choose a PNG or JPEG picture." });
        if (!(await drafts.setPicture(who.campaignId, who.owner, picture))) {
          await dropPicture(db, picture, who.campaignId, "draft-portrait");
          throw new TableError("not-found");
        }
        return { portrait: pictureUrl(who, picture) };
      });

      scope.delete(`${way.base}/portrait`, guarded(way), async (request, reply) => {
        const who = await way.whose(request, reply);
        if (!who) return reply;
        if (!(await drafts.setPicture(who.campaignId, who.owner, null))) throw new TableError("not-found");
        return reply.code(204).send();
      });
    }
  });
}
