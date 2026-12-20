import {
  calculate,
  type CharacterDraft,
  type CharacterDraftChange,
  type CharacterView,
  type Command,
  type PublicDefinition,
} from "@hireling/shared";
import { reactive } from "vue";
import { ApiError, request } from "../../admin/api";
import { words } from "../api";
import { clearDrafts } from "../build/drafts";
import { uuid } from "../store";

type Part = Exclude<keyof CharacterDraft, "portrait">;

/** The draft of this phone at the table, or the one it makes for a campaign it manages. */
export const draftBase = (campaign?: string): string =>
  campaign ? `/api/admin/campaigns/${encodeURIComponent(campaign)}/draft` : "/api/table/draft";

const empty = (): CharacterDraft => ({
  name: "",
  fields: {},
  attributes: {},
  abilities: [],
  items: [],
  background: [],
  pools: {},
});

/** Rules screens answer for a phone with a seat, which whoever adds a sheet may not have. */
export function withoutRules(definition: PublicDefinition): PublicDefinition {
  const plain = <T extends { ruleEntry?: string }>(list: T[] = []): T[] =>
    list.map((entry) => {
      const rest = { ...entry };
      delete rest.ruleEntry;
      return rest;
    });
  return {
    ...definition,
    attributes: plain(definition.attributes),
    skills: plain(definition.skills),
    pools: plain(definition.pools),
    abilities: plain(definition.abilities),
    items: plain(definition.items),
    keywords: plain(definition.keywords),
    ...(definition.derived ? { derived: plain(definition.derived) } : {}),
  };
}

const without = <T>(held: Record<string, T> | undefined, id: string): Record<string, T> =>
  Object.fromEntries(Object.entries(held ?? {}).filter(([key]) => key !== id));
const set = <T>(held: Record<string, T> | undefined, id: string, value: T | null): Record<string, T> =>
  value === null ? without(held, id) : { ...held, [id]: value };

/** The maximums the definition's formulas give for what the sheet holds. */
function calculated(definition: PublicDefinition, draft: CharacterDraft): Map<string, number> {
  return new Map(
    (definition.derived ?? []).flatMap(({ pool, formula }) => {
      const max = pool && formula ? calculate(formula, draft) : undefined;
      return pool && max !== undefined && max >= 1 && max <= 999 ? [[pool, max] as const] : [];
    }),
  );
}

/** Applies a change of a sheet to the draft, and names the parts it touched. */
function apply(draft: CharacterDraft, command: Command, definition: PublicDefinition): Part[] {
  switch (command.type) {
    case "character.name":
      draft.name = command.name;
      return ["name"];
    case "character.field":
      draft.fields = set(draft.fields, command.field, command.value.length ? command.value : null);
      return ["fields"];
    case "character.intro":
      draft.intro = command.text;
      return ["intro"];
    case "character.background":
      draft.background = command.sections.map(({ heading, text }) => ({ heading, text }));
      return ["background"];
    case "attribute.set":
      draft.attributes = set(draft.attributes, command.attribute, command.value);
      return ["attributes"];
    case "skill.set":
      draft.skills = set(draft.skills, command.skill, command.value);
      return ["skills"];
    case "derived.set":
      draft.derived = set(draft.derived, command.id, command.value);
      return ["derived"];
    case "own.add":
      draft.own = [
        ...(draft.own ?? []),
        { id: `own-${uuid()}`, kind: command.kind, label: command.label, value: command.value },
      ];
      return ["own"];
    case "own.set": {
      const { id, value } = command;
      draft.own = (draft.own ?? []).flatMap((entry) =>
        entry.id !== id ? [entry] : value === null ? [] : [{ ...entry, value }],
      );
      return ["own"];
    }
    case "entry.add": {
      const { kind, label, ref, note } = command;
      if (kind === "item") {
        // The server takes an id once: a second of one thing from the rules is kept by its name.
        const id = ref && !draft.items.some((item) => item.id === ref) ? ref : undefined;
        draft.items = [...draft.items, { ...(id ? { id } : {}), label, ...(note ? { note } : {}) }];
        return ["items"];
      }
      const id = ref ?? `free-${uuid()}`;
      draft.abilities = [...draft.abilities, { id, label, ...(note ? { text: note } : {}) }];
      return ["abilities"];
    }
    case "entry.remove": {
      const kept = <T>(list: T[]) => list.filter((_, index) => index !== command.index);
      if (command.kind === "item") {
        draft.items = kept(draft.items);
        return ["items"];
      }
      draft.abilities = kept(draft.abilities);
      return ["abilities"];
    }
    case "pool.add":
      draft.pools = {
        ...draft.pools,
        [`own-${uuid()}`]: { value: command.max, max: command.max, label: command.label },
      };
      return ["pools"];
    case "pool.max": {
      const held = draft.pools[command.pool];
      const pool = definition.pools.find((p) => p.id === command.pool);
      const harm = (pool?.start ?? (pool?.role === "harm" ? "empty" : "full")) === "empty";
      draft.pools = {
        ...draft.pools,
        [command.pool]: { ...held, value: harm ? 0 : command.max, max: command.max },
      };
      return ["pools"];
    }
    case "pool.remove":
      draft.pools = without(draft.pools, command.pool);
      return ["pools"];
    default:
      // Where a pool stands is the definition's to say once the character is added.
      return [];
  }
}

export function createDraftStore(base: string) {
  const state = reactive({
    draft: empty(),
    /** The server holds a draft. */
    stored: false,
    offline: false,
    problem: "",
  });
  /** Parts changed here that the server does not have yet. */
  const dirty = new Set<Part>();
  let chain: Promise<void> = Promise.resolve();
  /** Done or discard: a save from now on would make a new draft. */
  let closed = false;

  function failed(error: unknown): void {
    state.offline = error instanceof ApiError && error.status === 0;
    state.problem = words(error);
  }

  /** What the server answered, with what is not sent yet on top. */
  function take(answer: CharacterDraft): void {
    const next = Object.entries({ ...empty(), ...answer }).filter(([part]) => !dirty.has(part as Part));
    const local = Object.entries(state.draft).filter(([part]) => dirty.has(part as Part));
    state.draft = Object.fromEntries([...next, ...local]) as unknown as CharacterDraft;
  }

  function body(parts: Part[]): CharacterDraftChange {
    const draft = state.draft;
    const all: Required<Omit<CharacterDraftChange, "name">> = {
      preset: draft.preset ?? "",
      fields: draft.fields,
      intro: draft.intro ?? "",
      attributes: draft.attributes,
      skills: draft.skills ?? {},
      derived: draft.derived ?? {},
      own: draft.own ?? [],
      abilities: draft.abilities,
      items: draft.items,
      background: draft.background,
      pools: Object.fromEntries(
        Object.entries(draft.pools).map(([id, { max, label }]) => [id, { max, ...(label ? { label } : {}) }]),
      ),
    };
    return {
      name: draft.name,
      ...Object.fromEntries(parts.flatMap((part) => (part === "name" ? [] : [[part, all[part]]]))),
    };
  }

  /** Added or discarded elsewhere: nothing typed for it may make it again. */
  function gone(): void {
    dirty.clear();
    state.draft = empty();
    state.stored = false;
    state.offline = false;
    state.problem = "";
    clearDrafts();
  }

  /** A refused save also answers "not found" for a preset that is no longer offered. */
  const missing = (): Promise<boolean> =>
    request("GET", base).then(
      () => false,
      (error: unknown) => error instanceof ApiError && error.status === 404,
    );

  async function push(): Promise<void> {
    if (closed || !dirty.size || !state.draft.name) return;
    const parts = [...dirty];
    dirty.clear();
    try {
      take(await request<CharacterDraft>("PUT", base, { json: body(parts) }));
      state.stored = true;
      state.offline = false;
      state.problem = "";
    } catch (error) {
      if (state.stored && error instanceof ApiError && error.status === 404 && (await missing())) return gone();
      for (const part of parts) dirty.add(part);
      failed(error);
    }
  }

  const save = (): Promise<void> => (chain = chain.then(push));

  return {
    state,
    get unsaved(): boolean {
      return dirty.size > 0 && Boolean(state.draft.name);
    },
    save,

    /** Reads the saved draft. Throws where the server cannot be asked. */
    async load(): Promise<void> {
      await chain;
      closed = false;
      try {
        take(await request<CharacterDraft>("GET", base));
        state.stored = true;
      } catch (error) {
        if (!(error instanceof ApiError && error.status === 404)) throw error;
        if (state.stored) gone();
      }
      state.offline = false;
      state.problem = "";
      void save();
    },

    send(command: Command, definition: PublicDefinition): void {
      const before = calculated(definition, state.draft);
      const parts = apply(state.draft, command, definition);
      if (!parts.length) return;
      if (!command.type.startsWith("pool.")) {
        // A maximum that was calculated follows what it was calculated from; a typed one stays.
        for (const [pool, max] of calculated(definition, state.draft)) {
          const held = state.draft.pools[pool];
          if (held?.max !== before.get(pool) || held?.max === max) continue;
          apply(state.draft, { type: "pool.max", character: "", pool, max }, definition);
          parts.push("pools");
        }
      }
      for (const part of parts) dirty.add(part);
      void save();
    },

    /** Another preset fills numbers, abilities and pools in again. */
    preset(id: string): void {
      if (id) state.draft.preset = id;
      else delete state.draft.preset;
      for (const part of ["attributes", "abilities", "pools"] as const) dirty.delete(part);
      dirty.add("preset");
      void save();
    },

    async portrait(file: File): Promise<void> {
      await save();
      if (!state.stored) throw new ApiError(400, "Enter the character's name first.");
      const form = new FormData();
      form.append("file", file);
      const sent = chain.then(() => request<{ portrait: string }>("POST", `${base}/portrait`, { form }));
      chain = sent.then(
        ({ portrait }) => void (state.draft.portrait = portrait),
        () => undefined,
      );
      await sent;
      await chain;
    },

    async removePortrait(): Promise<void> {
      await request("DELETE", `${base}/portrait`);
      delete state.draft.portrait;
    },

    /**
     * Ends the draft through `last`, after every save on its way. False when something is still unsaved,
     * which only a draft about to be thrown away may be.
     */
    async finish(last: () => Promise<unknown>, { discard = false } = {}): Promise<boolean> {
      const held = state.stored;
      if (!discard) await save();
      else await chain;
      // Also false when the last save found the draft gone: there is nothing left to add.
      if (!discard && (dirty.size || (held && !state.stored))) return false;
      closed = true;
      try {
        await last();
      } catch (error) {
        closed = false;
        throw error;
      }
      dirty.clear();
      state.draft = empty();
      state.stored = false;
      clearDrafts();
      return true;
    },

    discard(): Promise<boolean> {
      return this.finish(
        async () => {
          if (state.stored) await request("DELETE", base);
        },
        { discard: true },
      );
    },

    /** The draft as the parts of a sheet take it. */
    character(id: string): CharacterView {
      const { draft } = state;
      return { ...draft, id, seat: null, mine: true };
    },
  };
}

export type DraftStore = ReturnType<typeof createDraftStore>;

const stores = new Map<string, DraftStore>();

/** One for each draft while the page is open, so that leaving the screen loses nothing unsent. */
export function draftStore(base: string, campaign: string): DraftStore {
  const key = `${campaign} ${base}`;
  const store = stores.get(key) ?? createDraftStore(base);
  stores.set(key, store);
  return store;
}

/** The character last added from a campaign page, to be said there once. */
export const added = { name: "" };
