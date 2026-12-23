import {
  calculate,
  type CharacterData,
  type CharacterPreview,
  type Lobby,
  type PublicDefinition,
  type RememberedCampaign,
  type SystemDefinition,
} from "@hireling/shared";
import { digest, hashPassword, lockoutSeconds, newCode, newToken, verifyPassword } from "../auth/secrets.js";
import type { Db } from "../db/db.js";
import type { Member } from "../session/channel.js";
import type { Sessions } from "../session/service.js";
import type { SessionEvent } from "../session/state.js";
import { createSystemStore } from "../systems/store.js";
import {
  layered,
  type LayeredEntry,
  type RuleHit,
  type RuleText,
  type RuleView,
  ruleView,
  searchRules,
  type Contents,
  contents,
} from "../lookup/rules.js";
import { type ReferenceDocument, SETTING_ID, withDocuments } from "../lookup/documents.js";
import { campaignPicture, campaignPicturesBy, withPicture } from "../lookup/pictures.js";
import { everInSetting, playerBook } from "../lookup/setting.js";
import type { JournalEntry } from "../session/journal.js";

export class TableError extends Error {
  constructor(readonly reason: "not-found" | "taken" | "wrong-pin" | "wrong-password" | "locked" | "not-allowed" | "invalid") {
    super(reason);
  }
}

const INVITE_DAYS = 7;
const UNBOUNDED = 999;
const ROOM_CODE_LENGTH = 6;

export interface Device {
  tokenHash: string;
  campaignId: string;
  seatId: string | null;
  /** Entered the GM password, so may prepare and run the campaign. */
  manages: boolean;
  /** Null for a device from before phones were remembered. */
  phoneHash: string | null;
}

export interface Claim {
  /** An existing character, a new one by name, or the GM seat. */
  character?: string;
  newCharacter?: { name: string; pools: Record<string, number>; preset?: string };
  gm?: boolean;
  pin?: string;
  /** Set when the sender agreed to take a seat another device holds. */
  takeOver?: boolean;
}

export function createTables(db: Db, sessions: Sessions, now: () => Date = () => new Date()) {
  const systems = createSystemStore(db);

  async function currentSession(campaignId: string): Promise<string> {
    const { rows } = await db.query<{ id: string }>(
      "SELECT id FROM game_sessions WHERE campaign_id = $1 ORDER BY number DESC LIMIT 1",
      [campaignId],
    );
    if (!rows[0]) throw new TableError("not-found");
    return rows[0].id;
  }

  async function definitionOf(campaignId: string): Promise<SystemDefinition> {
    const { rows } = await db.query<{ system_id: string; definition_version: number }>(
      "SELECT system_id, definition_version FROM campaigns WHERE id = $1",
      [campaignId],
    );
    const definition = rows[0] && (await systems.load(rows[0].system_id, Number(rows[0].definition_version)));
    if (!definition) throw new TableError("not-found");
    return definition;
  }

  async function rulesOf(campaignId: string): Promise<LayeredEntry[]> {
    const { rows } = await db.query<{ entry_id: string; off: boolean; body: RuleText | null }>(
      "SELECT entry_id, off, body FROM rule_overrides WHERE campaign_id = $1 ORDER BY entry_id",
      [campaignId],
    );
    const overrides = rows.map((row) => ({ entry: row.entry_id, off: row.off, ...(row.body ? { body: row.body } : {}) }));
    const documents = await db.query<ReferenceDocument>(
      "SELECT kind, name, sections, secret FROM reference_documents WHERE campaign_id = $1 ORDER BY created_at, id",
      [campaignId],
    );
    return layered(withDocuments((await definitionOf(campaignId)).ruleEntries, documents.rows), overrides);
  }

  async function settingClosed(campaignId: string): Promise<boolean> {
    const { rows } = await db.query<{ setting_closed: boolean }>("SELECT setting_closed FROM campaigns WHERE id = $1", [
      campaignId,
    ]);
    return rows[0]?.setting_closed === true;
  }

  /** The entries the device's holder may know of. The GM's own audience rule is applied on top. */
  async function readableRules(
    device: Device,
    warned = false,
  ): Promise<{ gm: boolean; closed: boolean; entries: LayeredEntry[] }> {
    const gm = warned || (await isGm(device));
    const entries = await rulesOf(device.campaignId);
    if (gm) return { gm, closed: false, entries };
    if (!(await settingClosed(device.campaignId))) return { gm, closed: false, entries };
    const marked = await everInSetting(db, device.campaignId);
    return { gm, closed: true, entries: entries.filter((entry) => !entry.setting && !marked.has(entry.id)) };
  }

  /**
   * Whether the book's pictures in an entry go to this reader. A campaign's rewrite can open a GM
   * entry to players, but not what the book shows in it; an entry it added is not the book's.
   */
  const picturesShown = (entry: LayeredEntry, gm: boolean): boolean =>
    !entry.added && (gm || (entry.original ?? entry).audience === "player");

  /** Whether the entry exists and a player could not read it. */
  async function keptFromPlayers(device: Device, id: string): Promise<boolean> {
    if (!(await rulesOf(device.campaignId)).some((entry) => entry.id === id)) return false;
    const { entries } = await readableRules(device);
    return !entries.some((entry) => entry.id === id && entry.audience === "player");
  }

  /** `written` is who the new words are for. Without the GM seat, GM-only rules need the accepted warning. */
  async function mayChangeRule(
    device: Device,
    admin: boolean,
    id: string,
    warned: boolean,
    written?: RuleText["audience"],
  ): Promise<void> {
    const gm = await isGm(device);
    if (!admin && !gm) throw new TableError("not-allowed");
    if (gm || warned) return;
    // Answered alike whether it exists or not: what a setting book holds is the GM's to know.
    if (id.startsWith(SETTING_ID)) throw new TableError("not-found");
    if (written === "gm" || (await keptFromPlayers(device, id))) throw new TableError("not-allowed");
  }

  async function isGm(device: Device): Promise<boolean> {
    const seat = await db.query("SELECT 1 FROM seats WHERE id = $1 AND kind = 'gm'", [device.seatId]);
    return seat.rows.length > 0;
  }

  /** Null when the phone already holds a device of this campaign. */
  async function newDevice(campaignId: string, phone: string): Promise<string | null> {
    const token = newToken();
    const made = await db.query(
      `INSERT INTO devices (token_hash, campaign_id, phone_hash) VALUES ($1, $2, $3)
       ON CONFLICT (phone_hash, campaign_id) DO NOTHING RETURNING 1`,
      [digest(token), campaignId, digest(phone)],
    );
    return made.rows.length ? token : null;
  }

  async function knowsPhone(phone: string): Promise<boolean> {
    const found = await db.query(
      `SELECT 1 FROM devices WHERE phone_hash = $1
       UNION ALL SELECT 1 FROM character_drafts WHERE phone_hash = $1 LIMIT 1`,
      [digest(phone)],
    );
    return found.rows.length > 0;
  }

  /**
   * The phone a request comes from. A value the server never issued is replaced, so nobody can choose
   * one for another phone. A device from before phones were remembered derives it from its table
   * token, so that requests sent together agree on one.
   */
  async function phoneFor(sent: string | undefined, tableToken: string | undefined, active: Device | null): Promise<string> {
    if (sent && (await knowsPhone(sent))) return sent;
    if (active) {
      const derived = digest(`phone:${tableToken}`);
      if (active.phoneHash === null || active.phoneHash === digest(derived)) return derived;
    }
    return newToken();
  }

  /** Links a device that belongs to no phone yet. A linked one never moves. */
  async function adopt(phone: string, device: Device): Promise<void> {
    await db.query(
      `UPDATE devices SET phone_hash = $2 WHERE token_hash = $1 AND phone_hash IS NULL
         AND NOT EXISTS (SELECT 1 FROM devices o WHERE o.phone_hash = $2 AND o.campaign_id = devices.campaign_id)`,
      [device.tokenHash, digest(phone)],
    );
  }

  /**
   * Gives a device a new token, and applies `change` with it. Whatever still carries the old one is
   * signed out. Null when the old token is already gone.
   */
  async function rotate(tokenHash: string, change = ""): Promise<string | null> {
    const token = newToken();
    const found = await db.transaction(async (tx) => {
      const moved = await tx.query(
        `UPDATE devices SET token_hash = $2${change && `, ${change}`} WHERE token_hash = $1 RETURNING 1`,
        [tokenHash, digest(token)],
      );
      if (moved.rows.length === 0) return false;
      await tx.query("UPDATE seats SET first_device = $2 WHERE first_device = $1", [tokenHash, digest(token)]);
      return true;
    });
    return found ? token : null;
  }

  async function held(phone: string, campaignId: string): Promise<{ tokenHash: string; removed: boolean } | undefined> {
    const { rows } = await db.query<{ tokenHash: string; removed: boolean }>(
      'SELECT token_hash AS "tokenHash", removed FROM devices WHERE phone_hash = $1 AND campaign_id = $2',
      [digest(phone), campaignId],
    );
    return rows[0];
  }

  /**
   * Only the campaign in use has a token anyone holds, so the one switched away from gets another,
   * and its open sockets look again and close.
   */
  async function retire(previous: Device | null, next: string): Promise<void> {
    if (!previous || previous.campaignId === next) return;
    await rotate(previous.tokenHash);
    await sessions.refresh(await currentSession(previous.campaignId));
  }

  /** The ready-made starts a player may pick from; the Gamemaster's are not named. */
  const presetsOf = (definition: SystemDefinition, closed: boolean) =>
    definition.entities.filter((e) => e.preset && e.audience === "player" && !(closed && e.setting));

  /** A preset only fills the sheet in; everything on it can be changed like anything typed. */
  async function newCharacterData(
    campaignId: string,
    { name, pools, preset: wanted }: NonNullable<Claim["newCharacter"]>,
  ): Promise<CharacterData> {
    const definition = await definitionOf(campaignId);
    const closed = wanted !== undefined && (await settingClosed(campaignId));
    const preset = wanted === undefined ? undefined : presetsOf(definition, closed).find((e) => e.id === wanted);
    if (wanted !== undefined && !preset) throw new TableError("not-found");
    const given = preset?.pools ?? {};
    const card = definition.cardFields.find((f) => f.id === preset?.type);
    const fields: CharacterData["fields"] =
      preset && (card?.kind === "text" || card?.kind === "list")
        ? { [card.id]: card.kind === "list" ? [preset.label] : preset.label }
        : {};
    const calculated = (pool: string): number | undefined => {
      const formula = definition.derived?.find((d) => d.pool === pool)?.formula;
      const max = formula && calculate(formula, { attributes: preset?.attributes, fields });
      return max !== undefined && max >= 1 ? max : undefined;
    };
    const entries = definition.pools
      .filter((pool) => pool.scope === "entity")
      .flatMap((pool) => {
        const max =
          (Object.hasOwn(given, pool.id) ? given[pool.id]?.max : undefined) ??
          pool.max ??
          (Object.hasOwn(pools, pool.id) ? pools[pool.id] : undefined) ??
          calculated(pool.id);
        if (max === undefined) return [];
        const start = pool.start ?? (pool.role === "harm" ? "empty" : "full");
        return [[pool.id, { value: start === "empty" ? 0 : max, max }] as const];
      });
    return {
      name,
      // The kind of preset names the card field its own name belongs in, where the system has one.
      fields,
      attributes: { ...preset?.attributes },
      abilities: definition.abilities
        .filter((a) => preset?.abilities?.includes(a.id) && !(closed && a.setting))
        .map(({ id, label, text }) => ({ id, label, ...(text !== undefined ? { text } : {}) })),
      items: [],
      background: [],
      pools: Object.fromEntries(entries),
    };
  }

  /** Checks a PIN, counting failures on the seat so it cannot be guessed. */
  /** The phone that sits there has a counter of its own: a stranger's wrong guesses do not lock it out. */
  async function checkPin(seatId: string, pin: string | undefined, holder = false): Promise<void> {
    const outcome = await db.transaction(async (tx) => {
      const [count, until] = holder ? ["holder_failed_count", "holder_locked_until"] : ["failed_count", "locked_until"];
      const { rows } = await tx.query<{ pin_hash: string | null; failed_count: number; locked_until: Date | null }>(
        `SELECT pin_hash, ${count} AS failed_count, ${until} AS locked_until FROM seats WHERE id = $1 FOR UPDATE`,
        [seatId],
      );
      const seat = rows[0];
      if (!seat?.pin_hash) return "ok" as const;
      if (seat.locked_until && seat.locked_until > now()) return "locked" as const;
      const right = pin !== undefined && (await verifyPassword(pin, seat.pin_hash));
      const failed = right ? 0 : Number(seat.failed_count) + 1;
      await tx.query(`UPDATE seats SET ${count} = $2, ${until} = $3 WHERE id = $1`, [
        seatId,
        failed,
        right ? null : new Date(now().getTime() + lockoutSeconds(failed) * 1000),
      ]);
      return right ? ("ok" as const) : ("wrong-pin" as const);
    });
    if (outcome !== "ok") throw new TableError(outcome);
  }

  const named = ({ id, label, ruleEntry }: { id: string; label: string; ruleEntry?: string }) => ({
    id,
    label,
    ...(ruleEntry !== undefined ? { ruleEntry } : {}),
  });

  /** Names every field, so a new part of a definition stays on the server until someone lists it. */
  function publicDefinition(definition: SystemDefinition, gm: boolean, closed: boolean, readable: ReadonlySet<string>) {
    const open = <T extends { setting?: true }>(list: T[]): T[] => (closed ? list.filter((item) => !item.setting) : list);
    // A link to a section the viewer may not read would tell them that it exists.
    const linked = <T extends { ruleEntry?: string }>(item: T): T => {
      if (item.ruleEntry === undefined || readable.has(item.ruleEntry)) return item;
      const rest = { ...item };
      delete rest.ruleEntry;
      return rest;
    };
    const pools = definition.pools.filter((pool) => gm || pool.scope !== "gm");
    // A value that is a pool's maximum would name the pool to a viewer who is not told of it.
    const derived = definition.derived?.filter((d) => d.pool === undefined || pools.some((pool) => pool.id === d.pool));
    return {
      system: {
        id: definition.system.id,
        name: definition.system.name,
        ...(definition.system.attribution !== undefined ? { attribution: definition.system.attribution } : {}),
      },
      attributes: definition.attributes.map(linked),
      skills: definition.skills.map(named).map(linked),
      abilities: open(definition.abilities).map(named).map(linked),
      items: open(definition.items)
        .map((item) => {
          // What an item's section says goes only to who may read that section.
          if (item.ruleEntry !== undefined && !readable.has(item.ruleEntry)) return linked(named(item));
          return linked({
            ...named(item),
            ...(item.kind ? { kind: item.kind } : {}),
            ...(item.stats ? { stats: item.stats } : {}),
            ...(item.traits.length
              ? { traits: item.traits.flatMap((id) => open(definition.keywords).find((k) => k.id === id)?.label ?? []) }
              : {}),
            ...(item.skill ? { skill: item.skill } : {}),
          });
        }),
      keywords: open(definition.keywords).map(named).map(linked),
      pools: pools
        .map(({ thresholds, ...pool }) => ({
          ...linked(pool),
          ...(thresholds ? { thresholds: thresholds.map(({ above, label }) => ({ above, label })) } : {}),
        })),
      conditions: definition.conditions.map(({ id, label, modifiers, ruleEntry }) => ({
        ...linked(named({ id, label, ...(ruleEntry !== undefined ? { ruleEntry } : {}) })),
        ...(modifiers ? { modifiers } : {}),
      })),
      testCategories: definition.testCategories.map(({ id, label, attribute, picksSkill, outcomes, ruleEntry }) => ({
        ...linked(ruleEntry !== undefined ? { ruleEntry } : {}),
        id,
        label,
        ...(attribute !== undefined ? { attribute } : {}),
        ...(picksSkill !== undefined ? { picksSkill } : {}),
        outcomes,
      })),
      cardFields: definition.cardFields,
      ...(derived ? { derived: derived.map(linked) } : {}),
      // As with a derived value, a goal paying a pool the viewer is not told of would name it.
      ...(definition.goal && pools.some((pool) => pool.id === definition.goal?.pool)
        ? { goal: definition.goal, ...(definition.goalTables ? { goalTables: definition.goalTables } : {}) }
        : {}),
      presets: presetsOf(definition, closed).map(({ id, label }) => ({ id, label })),
    } satisfies PublicDefinition;
  }

  return {
    currentSession,
    newCharacterData,

    /** What a sheet added from the campaign page is filled from. No rule is linked, so none is read. */
    async draftDefinition(campaignId: string): Promise<PublicDefinition> {
      await currentSession(campaignId);
      return publicDefinition(await this.openDefinition(campaignId), false, await settingClosed(campaignId), new Set());
    },

    /** What a new character of this campaign may refer to: a closed setting chapter is not part of it. */
    async openDefinition(campaignId: string): Promise<SystemDefinition> {
      const definition = await definitionOf(campaignId);
      if (!(await settingClosed(campaignId))) return definition;
      const open = <T extends { setting?: true }>(list: T[]) => list.filter((item) => !item.setting);
      return { ...definition, abilities: open(definition.abilities), items: open(definition.items) };
    },

    /** A character nobody has held yet, without anything of its story. */
    async preview(device: Device, id: string): Promise<CharacterPreview> {
      // Seen as the GM, so that nothing is left out; only what is named below leaves.
      const view = await sessions.view(await currentSession(device.campaignId), { seat: "", kind: "gm" });
      const found = view.characters.find((c) => c.id === id);
      if (!found) throw new TableError("not-found");
      const seat = await db.query("SELECT 1 FROM seats WHERE campaign_id = $1 AND character_id::text = $2", [
        device.campaignId,
        id,
      ]);
      if (seat.rows.length > 0) throw new TableError("not-allowed");
      const { name, fields, portrait, intro, attributes = {}, skills, derived, own, abilities = [], items = [] } = found;
      return {
        id,
        name,
        fields,
        ...(portrait ? { portrait } : {}),
        ...(intro ? { intro } : {}),
        attributes,
        ...(skills ? { skills } : {}),
        ...(derived ? { derived } : {}),
        ...(own ? { own } : {}),
        abilities,
        items,
        pools: Object.fromEntries(
          Object.entries(found.pools).map(([pool, { max, label }]) => [pool, { max, ...(label ? { label } : {}) }]),
        ),
      };
    },

    /** The installed systems, by name, with the notice the newest version of each carries. */
    async systems(): Promise<{ id: string; name: string; attribution?: string }[]> {
      const { rows } = await db.query<{ id: string; name: string; attribution: string | null }>(
        `SELECT id, name, (SELECT body->'system'->>'attribution' FROM definitions d
           WHERE d.system_id = s.id ORDER BY version DESC LIMIT 1) AS attribution
         FROM systems s ORDER BY name`,
      );
      return rows.map(({ attribution, ...system }) => ({ ...system, ...(attribution ? { attribution } : {}) }));
    },

    /** The whole definition of a campaign, for the server's own use. */
    definitionFor(campaignId: string): Promise<SystemDefinition> {
      return definitionOf(campaignId);
    },

    async definition(device: Device): Promise<PublicDefinition> {
      const { gm, closed, entries } = await readableRules(device);
      const readable = new Set(entries.filter((entry) => gm || entry.audience === "player").map((entry) => entry.id));
      return publicDefinition(await definitionOf(device.campaignId), gm, closed, readable);
    },

    /** The campaign's setting entries, for the GM's screens. */
    async settingEntries(campaignId: string): Promise<{ id: string; title: string }[]> {
      return (await rulesOf(campaignId))
        .filter((entry) => entry.source?.kind === "setting")
        .map(({ id, title }) => ({ id, title }));
    },

    async searchRules(device: Device, query: string, warned = false): Promise<RuleHit[]> {
      const { gm, entries } = await readableRules(device, warned);
      return searchRules(entries, query, gm);
    },

    async rule(device: Device, id: string, admin = false, warned = false): Promise<RuleView & { book: boolean }> {
      const { gm, entries } = await readableRules(device, warned);
      const found = ruleView(entries, id, gm);
      // An entry the viewer may not see is answered like one that does not exist.
      if (!found) throw new TableError("not-found");
      // Who edits for a table without a GM needs the audience; it is only ever "player" here.
      const editor = (admin || device.manages) && !gm && !(await db.query("SELECT 1 FROM seats WHERE campaign_id = $1 AND kind = 'gm'", [device.campaignId])).rows.length;
      const view: RuleView = editor ? { ...found, audience: "player" } : found;
      const book = await playerBook(db, device.campaignId, device.seatId);
      // The players' copy of the book has no GM pages, so there is nothing to open for such an entry.
      const shown = entries.filter(
        (entry) => (entry.id === id || view.parts.some((part) => part.id === entry.id)) && picturesShown(entry, gm),
      );
      const pictures = await campaignPicturesBy(db, device.campaignId, shown.map((entry) => entry.id));
      const parts = view.parts.map((part) => ({ ...part, pictures: pictures.get(part.id) ?? [] }));
      return { ...view, parts, pictures: pictures.get(id) ?? [], book: view.audience !== "gm" && book !== null };
    },

    async contents(device: Device, warned = false): Promise<Contents> {
      const { gm, entries } = await readableRules(device, warned);
      const tree = contents(entries, gm);
      const top = new Set(tree.sections.map((node) => node.id));
      const shown = entries.filter((entry) => top.has(entry.id) && picturesShown(entry, gm)).map((entry) => entry.id);
      const pictures = await campaignPicturesBy(db, device.campaignId, shown);
      return { ...tree, sections: tree.sections.map((node) => withPicture(node, pictures)) };
    },

    /** Where the file of a picture is, for a reader who may see its entry. Otherwise there is none. */
    async picture(device: Device, id: string, warned = false): Promise<{ job: string }> {
      const found = await campaignPicture(db, device.campaignId, id);
      if (found) {
        const { gm, entries } = await readableRules(device, warned);
        const held = entries.find((entry) => entry.id === found.entry);
        if (held && picturesShown(held, gm) && ruleView(entries, found.entry, gm)) return { job: found.job };
      }
      throw new TableError("not-found");
    },

    /**
     * Turns an entry off, rewrites it, or adds one. The GM's to do; the admin and whoever manages the
     * campaign may too, which is how a table without a GM changes its rules.
     */
    async overrideRule(
      device: Device,
      admin: boolean,
      id: string,
      change: { off?: boolean; body?: RuleText },
      warned = false,
    ) {
      await mayChangeRule(device, admin || device.manages, id, warned, change.body?.audience);
      const exists = (await rulesOf(device.campaignId)).some((entry) => entry.id === id);
      if (!exists && !change.body) throw new TableError("not-found");
      await db.query(
        `INSERT INTO rule_overrides (campaign_id, entry_id, off, body) VALUES ($1, $2, $3, $4::jsonb)
         ON CONFLICT (campaign_id, entry_id) DO UPDATE
         SET off = COALESCE($5, rule_overrides.off), body = COALESCE($4::jsonb, rule_overrides.body)`,
        [device.campaignId, id, change.off ?? false, change.body ? JSON.stringify(change.body) : null, change.off ?? null],
      );
    },

    /** Back to the book's version. An added entry disappears. */
    async restoreRule(device: Device, admin: boolean, id: string, warned = false): Promise<void> {
      await mayChangeRule(device, admin || device.manages, id, warned);
      await db.query("DELETE FROM rule_overrides WHERE campaign_id = $1 AND entry_id = $2", [device.campaignId, id]);
    },

    journal(member: Member): Promise<JournalEntry[]> {
      return sessions.journal(member.sessionId, member.viewer);
    },

    /** A one-time code that lets someone who is not the admin start a campaign. */
    async createInvite(): Promise<string> {
      const code = newCode(10);
      const expires = new Date(now().getTime() + INVITE_DAYS * 86_400_000);
      await db.query("INSERT INTO invites (code_hash, expires_at) VALUES ($1, $2)", [digest(code), expires]);
      return code;
    },

    /** The codes that still work. A code itself is shown only when it is made: only its hash is kept. */
    async invites(): Promise<{ id: string; expiresAt: Date }[]> {
      const { rows } = await db.query<{ id: string; expiresAt: Date }>(
        'SELECT id, expires_at AS "expiresAt" FROM invites WHERE expires_at > $1 ORDER BY expires_at DESC, id',
        [now()],
      );
      return rows;
    },

    async revokeInvite(id: string): Promise<void> {
      const gone = await db.query("DELETE FROM invites WHERE id = $1 RETURNING 1", [id]);
      if (gone.rows.length === 0) throw new TableError("not-found");
    },

    async createCampaign(input: {
      name: string;
      systemId: string;
      admin: boolean;
      password: string;
      invite?: string;
      phone: string;
      active: Device | null;
    }): Promise<{ id: string; roomCode: string; token: string }> {
      const definition = await systems.load(input.systemId);
      if (!definition) throw new TableError("not-found");
      const id = crypto.randomUUID();
      const session = crypto.randomUUID();
      const roomCode = newCode(ROOM_CODE_LENGTH);
      const passwordHash = await hashPassword(input.password);

      await db.transaction(async (tx) => {
        if (!input.admin) {
          const used = await tx.query("DELETE FROM invites WHERE code_hash = $1 AND expires_at > $2 RETURNING 1", [
            digest((input.invite ?? "").trim().toUpperCase()),
            now(),
          ]);
          if (used.rows.length === 0) throw new TableError("not-allowed");
        }
        const version = await tx.query<{ version: number }>(
          "SELECT MAX(version) AS version FROM definitions WHERE system_id = $1",
          [input.systemId],
        );
        await tx.query(
          `INSERT INTO campaigns (id, name, system_id, definition_version, room_code, gm_password_hash)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [id, input.name, input.systemId, version.rows[0]?.version, roomCode, passwordHash],
        );
        await tx.query("INSERT INTO game_sessions (id, campaign_id, number) VALUES ($1, $2, 1)", [session, id]);
      });

      if (input.active) await adopt(input.phone, input.active);
      // The campaign is new, so the phone holds no device of it yet.
      const token = (await newDevice(id, input.phone)) as string;
      await db.query("UPDATE devices SET manages = true, gm_known = true WHERE token_hash = $1", [digest(token)]);
      const shared: SessionEvent[] = definition.pools
        .filter((pool) => pool.scope !== "entity")
        .map((pool) => ({
          type: "shared-pool-added",
          pool: pool.id,
          value: 0,
          ...(pool.max === undefined ? { max: UNBOUNDED, unbounded: true as const } : { max: pool.max }),
        }));
      if (shared.length > 0) await sessions.system(session, shared);
      await retire(input.active, id);
      return { id, roomCode, token };
    },

    /**
     * The room code admits a phone to a campaign, holding no seat yet. A phone that already holds the
     * campaign switches to it. Null when that is the campaign in use, whose token stays.
     */
    async join(roomCode: string, phone: string, active: Device | null): Promise<string | null> {
      const { rows } = await db.query<{ id: string }>("SELECT id FROM campaigns WHERE room_code = $1", [
        roomCode.replace(/[^a-z0-9]/gi, "").toUpperCase(),
      ]);
      const campaignId = rows[0]?.id;
      if (!campaignId) throw new TableError("not-found");
      if (active) await adopt(phone, active);
      // A phone already known to this campaign stays itself: a new identity would lose what it owns.
      if (active?.campaignId === campaignId) return null;
      let token = await newDevice(campaignId, phone);
      if (!token) {
        const known = await held(phone, campaignId);
        // A removed one comes back with nothing but its identity.
        const revive = "seat_id = CASE WHEN removed THEN NULL ELSE seat_id END, manages = manages AND NOT removed, removed = false";
        token = known ? await rotate(known.tokenHash, revive) : null;
        if (!token) throw new TableError("taken");
      }
      await retire(active, campaignId);
      return token;
    },

    adopt,
    knowsPhone,
    phoneFor,

    /** The campaigns this phone remembers, in the order it first joined them. */
    async campaigns(phone: string, active: Device | null): Promise<RememberedCampaign[]> {
      const { rows } = await db.query<{
        id: string;
        name: string;
        token_hash: string;
        kind: "player" | "gm" | null;
        character_id: string | null;
      }>(
        `SELECT c.id, c.name, d.token_hash, s.kind, s.character_id
         FROM devices d JOIN campaigns c ON c.id = d.campaign_id LEFT JOIN seats s ON s.id = d.seat_id
         WHERE d.phone_hash = $1 AND NOT d.removed ORDER BY d.created_at, c.id`,
        [digest(phone)],
      );
      return Promise.all(
        rows.map(async ({ id, name, token_hash, kind, character_id }) => {
          // Seen as a viewer with no seat, so only what everyone may see can appear.
          const view = character_id && (await sessions.view(await currentSession(id), { seat: "", kind: "player" }));
          const character = view ? view.characters.find((c) => c.id === character_id)?.name : undefined;
          return {
            id,
            name,
            active: token_hash === active?.tokenHash,
            seat: kind,
            ...(character !== undefined ? { character } : {}),
          };
        }),
      );
    },

    /** The new token of a campaign the phone holds, or null when it is the one in use. */
    async switchTo(phone: string, campaignId: string, active: Device | null): Promise<string | null> {
      if (active) await adopt(phone, active);
      const known = await held(phone, campaignId);
      if (!known || known.removed) throw new TableError("not-found");
      if (known.tokenHash === active?.tokenHash) return null;
      const token = await rotate(known.tokenHash);
      if (!token) throw new TableError("not-found");
      await retire(active, campaignId);
      return token;
    },

    /** Frees the seat and ends management. The character and its PIN stay. */
    async remove(phone: string, campaignId: string, active: Device | null): Promise<void> {
      if (active) await adopt(phone, active);
      const known = await held(phone, campaignId);
      if (!known || known.removed) throw new TableError("not-found");
      await rotate(known.tokenHash, "seat_id = NULL, manages = false, removed = true");
      await sessions.refresh(await currentSession(campaignId));
    },

    async device(token: string | undefined): Promise<Device | null> {
      if (!token) return null;
      const { rows } = await db.query<{
        campaign_id: string;
        seat_id: string | null;
        manages: boolean;
        phone_hash: string | null;
      }>(
        "SELECT campaign_id, seat_id, manages, phone_hash FROM devices WHERE token_hash = $1",
        [digest(token)],
      );
      const found = rows[0];
      if (!found) return null;
      return {
        tokenHash: digest(token),
        campaignId: found.campaign_id,
        seatId: found.seat_id,
        manages: found.manages,
        phoneHash: found.phone_hash,
      };
    },

    /**
     * Gives the phone the right to manage its campaign. A phone that has entered the password before
     * is counted on its own, so strangers failing on purpose cannot lock it out. Everyone else shares
     * the campaign's count.
     */
    async unlock(device: Device, password: string): Promise<void> {
      const outcome = await db.transaction(async (tx) => {
        type Attempts = { gm_failed_count: number; gm_locked_until: Date | null };
        const campaign = (
          await tx.query<Attempts & { gm_password_hash: string | null }>(
            "SELECT gm_password_hash, gm_failed_count, gm_locked_until FROM campaigns WHERE id = $1 FOR NO KEY UPDATE",
            [device.campaignId],
          )
        ).rows[0];
        if (!campaign?.gm_password_hash) return "not-allowed" as const;
        const own = (
          await tx.query<Attempts>(
            "SELECT gm_failed_count, gm_locked_until FROM devices WHERE token_hash = $1 AND gm_known FOR NO KEY UPDATE",
            [device.tokenHash],
          )
        ).rows[0];
        const counter = own ?? campaign;
        if (counter.gm_locked_until && counter.gm_locked_until > now()) return "locked" as const;

        const right = await verifyPassword(password, campaign.gm_password_hash);
        const failed = right ? 0 : Number(counter.gm_failed_count) + 1;
        await tx.query(
          `UPDATE ${own ? "devices" : "campaigns"} SET gm_failed_count = $2, gm_locked_until = $3
           WHERE ${own ? "token_hash" : "id"} = $1`,
          [
            own ? device.tokenHash : device.campaignId,
            failed,
            right ? null : new Date(now().getTime() + lockoutSeconds(failed) * 1000),
          ],
        );
        if (!right) return "wrong-password" as const;
        await tx.query("UPDATE devices SET manages = true, gm_known = true WHERE token_hash = $1", [device.tokenHash]);
        return "ok" as const;
      });
      if (outcome !== "ok") throw new TableError(outcome);
    },

    /**
     * Sets or replaces a campaign's GM password; the caller has checked that the sender may manage it.
     * The first one ends nothing. A later one ends the right and the GM seat on every other phone.
     */
    async setPassword(
      campaignId: string,
      password: string,
      admin: boolean,
      device: Device | null,
      phone?: string,
    ): Promise<void> {
      const passwordHash = await hashPassword(password);
      const keep = device?.campaignId === campaignId ? device.tokenHash : "";
      const replaced = await db.transaction(async (tx) => {
        const { rows } = await tx.query<{ set: boolean }>(
          'SELECT gm_password_hash IS NOT NULL AS "set" FROM campaigns WHERE id = $1 FOR UPDATE',
          [campaignId],
        );
        if (!rows[0]) throw new TableError("not-found");
        if (!admin) {
          // Another manager may have replaced the password since the request was let in.
          const still = await tx.query("SELECT 1 FROM devices WHERE token_hash = $1 AND manages", [keep]);
          if (!rows[0].set || still.rows.length === 0) throw new TableError("not-allowed");
        }
        await tx.query(
          "UPDATE campaigns SET gm_password_hash = $2, gm_failed_count = 0, gm_locked_until = NULL WHERE id = $1",
          [campaignId, passwordHash],
        );
        if (!rows[0].set) return false;
        await tx.query(
          `UPDATE devices SET manages = false, gm_known = false, gm_failed_count = 0, gm_locked_until = NULL,
             seat_id = CASE WHEN seat_id IN (SELECT id FROM seats WHERE campaign_id = $1 AND kind = 'gm')
               THEN NULL ELSE seat_id END
           WHERE campaign_id = $1 AND token_hash <> $2 AND ($3::text IS NULL OR phone_hash IS DISTINCT FROM $3)`,
          // The sender's phone may hold this campaign without using it.
          [campaignId, keep, phone ? digest(phone) : null],
        );
        return true;
      });
      if (replaced) await sessions.refresh(await currentSession(campaignId));
    },

    async member(token: string | undefined): Promise<Member | null> {
      const device = await this.device(token);
      if (!device?.seatId) return null;
      const { rows } = await db.query<{ kind: "player" | "gm" }>("SELECT kind FROM seats WHERE id = $1", [
        device.seatId,
      ]);
      if (!rows[0]) return null;
      return {
        campaignId: device.campaignId,
        sessionId: await currentSession(device.campaignId),
        viewer: { seat: device.seatId, kind: rows[0].kind },
      };
    },

    /** What someone who has joined sees before choosing: public cards and which seats are held. */
    async lobby(device: Device): Promise<Lobby> {
      const session = await currentSession(device.campaignId);
      const seats = await db.query<{
        id: string;
        kind: string;
        character_id: string | null;
        display_name: string;
        pin: boolean;
        held: boolean;
      }>(
        `SELECT id, kind, character_id, display_name, pin_hash IS NOT NULL AS pin,
                EXISTS (SELECT 1 FROM devices d WHERE d.seat_id = seats.id) AS held
         FROM seats WHERE campaign_id = $1`,
        [device.campaignId],
      );
      // Projected for a viewer with no seat, so only what everyone may see can appear.
      const view = await sessions.view(session, { seat: "", kind: "player" });
      const campaign = await db.query<{ name: string; room_code: string; has_password: boolean }>(
        "SELECT name, room_code, gm_password_hash IS NOT NULL AS has_password FROM campaigns WHERE id = $1",
        [device.campaignId],
      );
      if (!campaign.rows[0]) throw new TableError("not-found");
      return {
        campaign: { id: device.campaignId, name: campaign.rows[0].name, roomCode: campaign.rows[0].room_code },
        manages: device.manages,
        hasPassword: campaign.rows[0].has_password,
        hasGm: seats.rows.some((seat) => seat.kind === "gm" && seat.held),
        mine: device.seatId,
        characters: view.characters.map(({ id, name, fields, portrait, intro }) => {
          const seat = seats.rows.find((s) => s.character_id === id);
          return {
            id,
            name,
            fields,
            ...(portrait ? { portrait } : {}),
            ...(intro ? { intro } : {}),
            heldBy: seat?.held ? seat.display_name : null,
            ...(seat ? { played: true as const } : {}),
            pin: seat?.pin ?? false,
            ...(seat && seat.id === device.seatId ? { mine: true } : {}),
          };
        }),
      };
    },

    /** `drafted` is a finished draft, taken as a new character under the id given. */
    async claim(
      device: Device,
      playerName: string,
      claim: Claim,
      admin = false,
      drafted?: { id: string; data: CharacterData },
    ): Promise<void> {
      const session = await currentSession(device.campaignId);
      const chosen = [claim.character, claim.newCharacter, claim.gm, drafted].filter(Boolean).length;
      if (chosen !== 1) throw new TableError("invalid");

      if (claim.gm && !admin && !device.manages) throw new TableError("not-allowed");

      let characterId = claim.character ?? null;
      if (claim.newCharacter) characterId = crypto.randomUUID();
      if (drafted) characterId = drafted.id;
      // Before any seat is made, so that a refused start leaves nothing behind.
      const data = claim.newCharacter ? await newCharacterData(device.campaignId, claim.newCharacter) : drafted?.data;
      const existing = await db.query<{ id: string; held: boolean }>(
        `SELECT id, EXISTS (SELECT 1 FROM devices d WHERE d.seat_id = seats.id AND d.token_hash <> $3) AS held
         FROM seats WHERE campaign_id = $1 AND ${claim.gm ? "kind = 'gm' AND $2::uuid IS NULL" : "character_id = $2::uuid"}`,
        [device.campaignId, claim.gm ? null : characterId, device.tokenHash],
      );
      let seatId = existing.rows[0]?.id;

      if (claim.character && !seatId) {
        const view = await sessions.view(session, { seat: "", kind: "player" });
        if (!view.characters.some((c) => c.id === claim.character)) throw new TableError("not-found");
      }
      if (seatId) {
        // A PIN is chosen by the seat's holder. Accepting one here would drop it without a word, or
        // let a stand-in lock the owner out.
        if (claim.pin) {
          const guarded = await db.query("SELECT 1 FROM seats WHERE id = $1 AND pin_hash IS NOT NULL", [seatId]);
          if (guarded.rows.length === 0) throw new TableError("invalid");
        }
        await checkPin(seatId, claim.pin);
        if (existing.rows[0]?.held && !claim.takeOver) throw new TableError("taken");
      } else {
        seatId = crypto.randomUUID();
        const pinHash = claim.pin && !claim.gm ? await hashPassword(claim.pin) : null;
        const made = await db.query(
          `INSERT INTO seats (id, campaign_id, kind, character_id, display_name, pin_hash)
           VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING RETURNING 1`,
          [seatId, device.campaignId, claim.gm ? "gm" : "player", characterId, playerName, pinHash],
        );
        // Another phone made this seat in the same moment.
        if (made.rows.length === 0) throw new TableError("taken");
      }

      await db.transaction(async (tx) => {
        if (claim.gm && !admin) {
          // The password may have changed since the request came in. A change holds this row too.
          await tx.query("SELECT 1 FROM campaigns WHERE id = $1 FOR UPDATE", [device.campaignId]);
          const still = await tx.query("SELECT 1 FROM devices WHERE token_hash = $1 AND manages", [device.tokenHash]);
          if (still.rows.length === 0) throw new TableError("not-allowed");
        }
        // Two phones may have passed the check above together: the row lock lets one of them through.
        await tx.query("SELECT 1 FROM seats WHERE id = $1 FOR UPDATE", [seatId]);
        if (!claim.takeOver) {
          const other = await tx.query("SELECT 1 FROM devices WHERE seat_id = $1 AND token_hash <> $2", [
            seatId,
            device.tokenHash,
          ]);
          if (other.rows.length > 0) throw new TableError("taken");
        }
        // One device per seat: whoever held it before is signed out of it.
        await tx.query("UPDATE devices SET seat_id = NULL WHERE seat_id = $1", [seatId]);
        await tx.query("UPDATE devices SET seat_id = $2, manages = manages OR $3 WHERE token_hash = $1", [
          device.tokenHash,
          seatId,
          claim.gm === true,
        ]);
        await tx.query(
          "UPDATE seats SET display_name = $2, first_device = COALESCE(first_device, $3) WHERE id = $1",
          [seatId, playerName, device.tokenHash],
        );
      });

      if (data && characterId) {
        await sessions.system(session, [{ type: "character-added", id: characterId, seat: seatId, data }]);
      } else if (characterId) {
        await sessions.system(session, [{ type: "character-seated", id: characterId, seat: seatId }]);
      }
      await sessions.refresh(session);
    },

    async setPin(device: Device, pin: string, current?: string): Promise<void> {
      const seatId = device.seatId;
      // The GM seat is guarded by the campaign's password alone.
      if (!seatId || (await isGm(device))) throw new TableError("not-allowed");
      // Counts failures and locks like any other PIN check. Passes when no PIN is set yet.
      const holds = await db.query("SELECT 1 FROM devices WHERE token_hash = $1 AND seat_id = $2", [device.tokenHash, seatId]);
      await checkPin(seatId, current, holds.rows.length > 0);
      const hash = await hashPassword(pin);
      // Only while this device still holds the seat: it may have been taken over meanwhile.
      const written = await db.query(
        `UPDATE seats SET pin_hash = $2, failed_count = 0, locked_until = NULL
         WHERE id = $1 AND EXISTS (SELECT 1 FROM devices WHERE token_hash = $3 AND seat_id = $1)
           -- A first PIN from a stand-in would lock the owner out.
           AND (pin_hash IS NOT NULL OR first_device IS NULL OR first_device = $3)
         RETURNING 1`,
        [seatId, hash, device.tokenHash],
      );
      if (written.rows.length === 0) throw new TableError("not-allowed");
    },

    /** Recovery for a forgotten PIN, or one set by the wrong person. */
    async resetPin(device: Device, character: string, admin: boolean): Promise<void> {
      // A GM seated before the campaign had a password manages nothing yet, but keeps this.
      const allowed = admin || device.manages || (await isGm(device));
      if (!allowed) throw new TableError("not-allowed");
      const reset = await db.query(
        `UPDATE seats SET pin_hash = NULL, first_device = NULL, failed_count = 0, locked_until = NULL, holder_failed_count = 0, holder_locked_until = NULL
         WHERE campaign_id = $1 AND character_id = $2 RETURNING 1`,
        [device.campaignId, character],
      );
      if (reset.rows.length === 0) throw new TableError("not-found");
    },

    async leave(device: Device): Promise<void> {
      await db.query("UPDATE devices SET seat_id = NULL WHERE token_hash = $1", [device.tokenHash]);
      // Open sockets of this device look again, and find they have no seat.
      await sessions.refresh(await currentSession(device.campaignId));
    },
  };
}

export type Tables = ReturnType<typeof createTables>;
