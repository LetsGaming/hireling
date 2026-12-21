import {
  calculate,
  type CharacterDraft,
  type CharacterDraftChange,
  type CharacterView,
  type Command,
  DRAFT_CAMPAIGN_HEADER,
  type PublicDefinition,
} from "@hireling/shared";
import { reactive } from "vue";
import { adminApi, ApiError, request } from "../../admin/api";
import { tableApi, words } from "../api";
import { clearDrafts, hasDraft } from "../build/drafts";
import { current } from "../kept";
import { uuid } from "../store";

type Part = Exclude<keyof CharacterDraft, "portrait">;

/** What a refused part is called on the steps. */
const PART_NAMES: Record<Part, string> = {
  name: "Name",
  preset: "Start from",
  fields: "Card",
  intro: "Introduction",
  attributes: "Attributes",
  skills: "Skills",
  derived: "Values",
  own: "Your own numbers",
  abilities: "Abilities",
  items: "Items",
  background: "Background",
  pools: "Pools",
};

const ELSEWHERE = "This phone is on another campaign now. Switch back to go on.";

const unreached = (error: unknown): boolean => error instanceof ApiError && error.status === 0;
const refusal = (error: unknown): boolean => error instanceof ApiError && (error.status === 400 || error.status === 404);
/** A Done answered like this may or may not have added the character. */
const unclear = (error: unknown): boolean =>
  error instanceof ApiError && (error.status === 0 || error.status === 404 || error.status >= 500);

/** The draft of this phone at the table, or the one it makes for a campaign it manages. */
export const draftBase = (campaign?: string): string =>
  campaign ? `/api/admin/campaigns/${encodeURIComponent(campaign)}/draft` : "/api/table/draft";

const stepKey = (campaign: string): string => `hireling.step ${campaign}`;

/** The step this phone was on in a campaign's draft, to go on there. Storage may be refused. */
export function stepLeft(campaign: string): string {
  try {
    return localStorage.getItem(stepKey(campaign)) ?? "";
  } catch {
    return "";
  }
}

export function leaveAt(campaign: string, step: string): void {
  try {
    localStorage.setItem(stepKey(campaign), step);
  } catch {
    // Going on then starts at the first step.
  }
}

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
      draft.background = command.sections.map(({ heading, text, choices, choose, most }) => ({
        heading,
        text,
        ...(choices ? { choices } : {}),
        ...(choose !== undefined ? { choose } : {}),
        ...(most !== undefined ? { most } : {}),
      }));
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

export function createDraftStore(base: string, campaign = "") {
  const atTable = base === draftBase();
  const headers: Record<string, string> = atTable && campaign ? { [DRAFT_CAMPAIGN_HEADER]: campaign } : {};
  const call = <T = void>(method: string, path: string, form?: FormData, json?: unknown): Promise<T> =>
    request<T>(method, path, { headers, ...(form ? { form } : {}), ...(json === undefined ? {} : { json }) });
  /** The table draft belongs to whatever campaign the phone is on, which may have changed in another tab. */
  const elsewhere = (): boolean => {
    const now = current();
    return atTable && campaign !== "" && now !== null && now !== campaign;
  };
  /** The characters the campaign had while there was still a draft. */
  let known = new Set<string>();
  const state = reactive({
    draft: empty(),
    /** The server holds a draft. */
    stored: false,
    offline: false,
    problem: "",
    /** The preset is not saved, so what it fills in is not here yet. */
    filling: false,
    /** The name of a draft that turned out to be a character already, until it has been said. */
    added: "",
    /** The name of a draft that a Done found discarded, until it has been said. */
    discarded: "",
  });
  /** Parts changed here that the server does not have yet. */
  const dirty = new Set<Part>();
  /** Parts the server refused: kept here, and not sent again until they change. */
  const refused = new Set<Part>();
  let flying = 0;
  /** A Done got no clear answer: the draft may be a character by now. */
  let doubtful = false;
  let chain: Promise<void> = Promise.resolve();
  /** Done or discard: a save from now on would make a new draft. */
  let closed = false;

  function failed(error: unknown): void {
    state.offline = unreached(error);
    state.problem = words(error);
  }

  /** What the server answered, with what is not sent yet on top. */
  function take(answer: CharacterDraft): void {
    const mine = (part: string) => dirty.has(part as Part) || refused.has(part as Part);
    const next = Object.entries({ ...empty(), ...answer }).filter(([part]) => !mine(part));
    const local = Object.entries(state.draft).filter(([part]) => mine(part));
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
    refused.clear();
    state.draft = empty();
    state.stored = false;
    state.offline = false;
    state.problem = "";
    state.filling = false;
    clearDrafts();
  }

  /** A refused save also answers "not found" for a preset that is no longer offered. */
  const missing = (): Promise<boolean> =>
    call("GET", base).then(
      () => false,
      (error: unknown) => error instanceof ApiError && error.status === 404,
    );

  /**
   * The draft a Done was sent for is no longer there: it is a character now, or somebody discarded it.
   * Throws while the campaign's characters cannot be read.
   */
  async function ended(): Promise<void> {
    const { name } = state.draft;
    const { characters } = atTable ? await tableApi.lobby() : await adminApi.campaign(campaign);
    doubtful = false;
    if (characters.some((character) => character.name === name && !known.has(character.id))) state.added = name;
    else state.discarded = name;
    gone();
  }

  /** After a Done without a clear answer. Throws while the server cannot be asked. */
  async function settle(): Promise<void> {
    if (!doubtful) return;
    try {
      await call("GET", base);
      doubtful = false;
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 404)) throw error;
      await ended();
    }
  }

  async function put(parts: Part[]): Promise<void> {
    const json = body(parts);
    // Changes made while this is on its way are told apart from what it carries.
    for (const part of parts) dirty.delete(part);
    flying++;
    try {
      const answer = await call<CharacterDraft>("PUT", base, undefined, json);
      for (const part of parts) refused.delete(part);
      take(answer);
      state.stored = true;
    } finally {
      flying--;
    }
  }

  /** One part at a time, to find the one that is refused and save the rest. */
  async function putEach(parts: Part[]): Promise<void> {
    await put(["name"]);
    for (const part of parts) {
      if (part === "name") continue;
      try {
        await put([part]);
      } catch (error) {
        if (!refusal(error)) {
          dirty.add(part);
          throw error;
        }
        // Changed again while on its way: the newer value has not been asked about.
        if (dirty.has(part)) continue;
        // A preset that cannot be had leaves nothing to correct: the server's choice stands.
        if (part === "preset") delete state.draft.preset;
        refused.add(part);
      }
    }
  }

  async function push(): Promise<void> {
    if (closed || !dirty.size || !state.draft.name) return;
    // Kept here until the phone is back on this campaign.
    if (elsewhere()) {
      state.problem = ELSEWHERE;
      return;
    }
    try {
      await settle();
    } catch (error) {
      return failed(error);
    }
    if (!dirty.size) return;
    // A preset goes first, so that what is typed over it is not filled over.
    const parts = [...dirty].sort((a, b) => Number(b === "preset") - Number(a === "preset"));
    try {
      try {
        await put(parts);
      } catch (error) {
        if (!refusal(error)) throw error;
        if (state.stored && (error as ApiError).status === 404 && (await missing())) return gone();
        for (const part of parts) dirty.add(part);
        await putEach(parts);
      }
      state.offline = false;
      state.problem = "";
    } catch (error) {
      for (const part of parts) if (!refused.has(part)) dirty.add(part);
      failed(error);
    }
    if (refused.size && !state.offline) {
      const names = [...refused].map((part) => PART_NAMES[part]).join(", ");
      state.problem = `Not saved: ${names}. Check what you entered there and change it.`;
    }
    state.filling = dirty.has("preset");
  }

  const save = (): Promise<void> => (chain = chain.then(push));

  function changed(part: Part): void {
    refused.delete(part);
    dirty.add(part);
  }

  return {
    state,
    /** For whatever else is sent about this draft. */
    headers,
    /** The campaign's characters as the screen read them, to tell later whether one was added. */
    knows(ids: string[]): void {
      if (!doubtful) known = new Set(ids);
    },
    get unsaved(): boolean {
      return dirty.size > 0 || refused.size > 0 || flying > 0;
    },
    save,

    /** Reads the saved draft. Throws where the server cannot be asked. */
    async load(): Promise<void> {
      await chain;
      closed = false;
      try {
        const answer = await call<CharacterDraft>("GET", base);
        doubtful = false;
        take(answer);
        state.stored = true;
      } catch (error) {
        if (!(error instanceof ApiError && error.status === 404)) throw error;
        if (doubtful) await ended();
        else if (state.stored) gone();
      }
      state.offline = false;
      if (!refused.size) state.problem = "";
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
      for (const part of parts) changed(part);
      void save();
    },

    /** Another preset fills numbers, abilities and pools in again. */
    preset(id: string): void {
      if (id) state.draft.preset = id;
      else delete state.draft.preset;
      for (const part of ["attributes", "abilities", "pools"] as const) {
        dirty.delete(part);
        refused.delete(part);
      }
      changed("preset");
      state.filling = true;
      void save();
    },

    async portrait(file: File): Promise<void> {
      if (!state.draft.name) throw new ApiError(400, "Enter the character's name first.");
      if (elsewhere()) throw new ApiError(409, ELSEWHERE);
      const offline = () => new ApiError(400, "Adding a picture needs a connection.");
      await save();
      if (state.offline) throw offline();
      if (!state.stored) throw new ApiError(400, state.problem || "Enter the character's name first.");
      const form = new FormData();
      form.append("file", file);
      flying++;
      const sent = chain.then(() => call<{ portrait: string }>("POST", `${base}/portrait`, form));
      chain = sent.then(
        ({ portrait }) => void (state.draft.portrait = portrait),
        () => undefined,
      );
      try {
        await sent;
      } catch (error) {
        throw unreached(error) ? offline() : error;
      } finally {
        flying--;
      }
      await chain;
    },

    async removePortrait(): Promise<void> {
      await call("DELETE", `${base}/portrait`).catch((error: unknown) => {
        throw unreached(error) ? new ApiError(400, "Deleting the picture needs a connection.") : error;
      });
      delete state.draft.portrait;
    },

    /**
     * Ends the draft through `last`, after every save on its way. False when something is still unsaved,
     * which only a draft about to be thrown away may be, or when it turns out to be added already.
     */
    async finish(last: () => Promise<unknown>, { discard = false } = {}): Promise<boolean> {
      if (elsewhere()) {
        if (discard) throw new ApiError(409, ELSEWHERE);
        state.problem = ELSEWHERE;
        return false;
      }
      const held = state.stored;
      if (!discard) await save();
      else await chain;
      // A refused preset left nothing behind that Done would drop.
      const lost = dirty.size > 0 || [...refused].some((part) => part !== "preset");
      // Also false when the last save found the draft gone: there is nothing left to add.
      if (!discard && (lost || (held && !state.stored))) return false;
      closed = true;
      try {
        await last();
      } catch (error) {
        // No answer, or nothing left to add: the draft says which, before anything is saved again.
        if (!discard && unclear(error)) {
          doubtful = true;
          await settle().catch(() => undefined);
        }
        closed = false;
        if (state.added || state.discarded) return false;
        throw error;
      }
      doubtful = false;
      dirty.clear();
      refused.clear();
      state.draft = empty();
      state.stored = false;
      state.filling = false;
      state.problem = "";
      clearDrafts();
      closed = false;
      return true;
    },

    discard(): Promise<boolean> {
      return this.finish(
        // Also without a draft seen here: a save whose answer was lost may have made one.
        async () => {
          await call("DELETE", base).catch((error: unknown) => {
            if (!(error instanceof ApiError && error.status === 404)) throw error;
          });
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

const stores = new Map<string, { campaign: string; store: DraftStore }>();

/** One for each draft while the page is open, so that leaving the screen loses nothing unsent. */
export function draftStore(base: string, campaign: string): DraftStore {
  const key = `${campaign} ${base}`;
  const found = stores.get(key) ?? { campaign, store: createDraftStore(base, campaign) };
  stores.set(key, found);
  return found.store;
}

/** What is typed for a sheet belongs to the campaign's draft, whichever way it is reached. */
export const draftKey = (campaign: string): string => `draft ${campaign}`;

// For as long as the page is open, also once the screen that typed it is gone.
if (typeof window !== "undefined") {
  window.addEventListener("beforeunload", (event) => {
    const open = [...stores.values()];
    if (open.some(({ campaign, store }) => store.unsaved || hasDraft(`${draftKey(campaign)} `))) event.preventDefault();
  });
  window.addEventListener("online", () => {
    for (const { store } of stores.values()) void store.save();
  });
}

/** The character last added from a campaign page, to be said there once. */
export const added = { name: "" };
