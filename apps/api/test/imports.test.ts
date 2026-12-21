import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { buildApp } from "../src/app.js";
import { createAdminAuth } from "../src/auth/admin.js";
import type { Db } from "../src/db/db.js";
import { type Importer, type ImportDraft, type ImportJob, ProfileRejectedError } from "../src/imports/client.js";
import { createSystemStore } from "../src/systems/store.js";
import { testDb } from "./helpers.js";

const fragment = JSON.parse(readFileSync(new URL("../../../fixtures/systems/d20-fragment.json", import.meta.url), "utf8"));
// No importer reads goals from a book yet.
delete fragment.goal;
delete fragment.goalTables;

const job = (status: ImportJob["status"]): ImportJob => ({
  id: "j1",
  profile: "synthetic",
  status,
  steps: [{ id: "read", label: "Read", state: status }],
});
const draft: ImportDraft = {
  definition: fragment,
  entries: [
    ...["attributes", "skills", "pools", "conditions", "testCategories", "keywords", "abilities", "entityTypes", "entities", "cardFields"].flatMap(
      (list) => (fragment[list] as { id: string }[]).map(({ id }) => ({ list_name: list, id, confidence: "high" as const })),
    ),
    { list_name: "ruleEntries", id: "frightened", confidence: "check", reason: "runs across a column", page: 2 },
    { list_name: "ruleEntries", id: "saving-throw-rule", confidence: "high", page: 1 },
  ],
  missing_goal_values: [],
  pictures: [],
  public_images: false,
};

let db: Db;
let app: FastifyInstance;
let dataDir: string;
let cookie: string;
let removed: string[];
let sent: { profile: string; own: string | undefined }[];

const makeImporter = (): Importer => ({
  profiles: async () => [{ id: "synthetic", name: "Synthetic" }],
  sheetProfiles: async () => [],
    adventureProfiles: async () => [],
    adventure: async () => ({ audience: "gm" as const, title: "", scenes: [] }),
  referenceProfiles: async () => [],
  reference: async () => ({ kind: "setting" as const, sections: [] }),
  sheets: async () => ({ characters: [] }),
  createJob: async (_path, profile, own) => {
    sent.push({ profile, own });
    return job("queued");
  },
  checkProfile: async (content) => {
    const id = /^id: (\S+)/.exec(content.toString("utf8"))?.[1];
    if (!id) throw new ProfileRejectedError(["layout: Field required"]);
    return { id, name: "My Book" };
  },
  job: async () => job("done"),
  draft: async () => draft,
  remove: async (id) => void removed.push(id),
  playerEditionWithoutSetting: async () => false,
  picture: async () => false,
  playerEdition: async (_id, target) => {
    await writeFile(target, "%PDF-1.7 players");
    return true;
  },
});
let importer: Importer;

beforeEach(async () => {
  removed = [];
  sent = [];
  importer = makeImporter();
  db = await testDb();
  dataDir = await mkdtemp(join(tmpdir(), "hireling-"));
  app = await buildApp({ db, imports: { importer, dataDir } });
  const auth = createAdminAuth(db);
  const tokens = await auth.claim((await auth.issueSetupCode()) ?? "", "correct horse battery");
  cookie = `hireling_admin=${tokens?.session}`;
});
afterEach(() => rm(dataDir, { recursive: true, force: true }));

const call = (method: "GET" | "POST" | "PUT" | "DELETE", url: string, payload?: object) =>
  app.inject({ method, url, headers: { cookie }, ...(payload ? { payload } : {}) });

function upload(content: string, headers: Record<string, string> = { cookie }, fileName = "../../evil.pdf") {
  const boundary = "x-boundary";
  const body = [
    `--${boundary}\r\nContent-Disposition: form-data; name="profile"\r\n\r\nsynthetic\r\n`,
    `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${fileName}"\r\n`,
    `Content-Type: application/pdf\r\n\r\n${content}\r\n--${boundary}--\r\n`,
  ].join("");
  return app.inject({
    method: "POST",
    url: "/api/admin/imports",
    headers: { ...headers, "content-type": `multipart/form-data; boundary=${boundary}` },
    payload: body,
  });
}

async function imported(): Promise<string> {
  const { id } = (await upload("%PDF-1.7 test")).json();
  await call("GET", `/api/admin/imports/${id}`);
  return `/api/admin/imports/${id}`;
}

test("only the admin can start or read an import", async () => {
  expect((await upload("%PDF-1.7", {})).statusCode).toBe(401);
  expect((await app.inject("/api/admin/import/profiles")).statusCode).toBe(401);
  expect(await readdir(dataDir)).toEqual([]);
});

test("keeps the upload under its own name and refuses what is not a PDF", async () => {
  expect((await upload("MZ not a pdf")).statusCode).toBe(415);
  expect(await readdir(dataDir)).toEqual([]);
  const { id } = (await upload("%PDF-1.7 test")).json();
  expect(await readdir(dataDir)).toEqual([`${id}.pdf`]);
});

test("lists doubtful entries first and folds GM-only content until asked", async () => {
  const base = await imported();
  const entries = (await call("GET", `${base}/entries`)).json() as { id: string; audience: string; body: unknown }[];
  expect(entries[0]?.id).toBe("frightened");
  const hidden = entries.find((e) => e.audience === "gm") as unknown as { id: string; list: string; body: unknown };
  expect(hidden).toMatchObject({ body: null, id: expect.stringMatching(/^~/) });
  expect(JSON.stringify(entries)).not.toMatch(/marsh-wight/);
  // The stand-in works where the id would: to open the entry and to decide about it.
  const opened = (await call("GET", `${base}/entries/${hidden.list}/${hidden.id}?revealGm=true`)).json();
  expect(opened).toMatchObject({ id: hidden.id, body: expect.any(Object) });
  expect((await call("POST", `${base}/entries/${hidden.list}/${hidden.id}/status`, { status: "skipped" })).statusCode).toBe(204);
  const revealed = (await call("GET", `${base}/entries?list=entities&revealGm=true`)).json();
  expect(revealed[0].body.label).toBe("Marsh Wight");
});

test("bulk accepts the sure entries, then seeds only what was accepted", async () => {
  const base = await imported();
  const before = draft.entries.length;
  expect((await call("POST", `${base}/accept-high`)).json()).toMatchObject({ accepted: before - 1 });
  expect((await call("GET", base)).json().counts).toEqual({ pending: 1, accepted: before - 1, skipped: 0 });
  expect((await call("POST", `${base}/seed`)).json()).toEqual({ systemId: "emberdeep", version: 1 });
  const stored = await createSystemStore(db).load("emberdeep");
  expect(stored?.ruleEntries.map((r) => r.id)).toEqual(["saving-throw-rule"]);
  expect(stored?.conditions[0]?.ruleEntry).toBeUndefined();
});

const refusal = async (base: string) => {
  const response = await call("POST", `${base}/seed`);
  expect(response.statusCode).toBe(422);
  return response.json() as { error: string; problems: Record<string, unknown>[] };
};

test("refuses to seed entries that do not fit together, and says which in parts", async () => {
  const base = await imported();
  await call("POST", `${base}/accept-high`);
  await call("POST", `${base}/entries/attributes/nerve/status`, { status: "skipped" });
  expect((await refusal(base)).problems).toContainEqual({
    code: "unknown-reference",
    list: "testCategories",
    id: "saving-throw",
    targetLists: ["attributes"],
    targetId: "nerve",
  });
});

test("places a badly shaped entry and its field", async () => {
  const base = await imported();
  await call("PUT", `${base}/entries/attributes/nerve`, { label: "Nerve", short: 3 });
  await call("POST", `${base}/accept-high`);
  expect((await refusal(base)).problems).toContainEqual({ code: "shape", list: "attributes", id: "nerve", field: "short" });
});

test("review decisions survive a second import of the same system", async () => {
  const first = await imported();
  await call("POST", `${first}/accept-high`);
  await call("POST", `${first}/entries/ruleEntries/frightened/status`, { status: "skipped" });
  const changed = structuredClone(draft);
  const [skill] = (changed.definition as unknown as { skills: { id: string; label: string }[] }).skills;
  if (skill) skill.label = `${skill.label} (reread)`;
  importer.draft = async () => changed;

  const second = await imported();
  const entries = (await call("GET", `${second}/entries`)).json() as { id: string; status: string }[];
  const status = (id: string) => entries.find((entry) => entry.id === id)?.status;
  expect(status("frightened")).toBe("skipped");
  expect(status("saving-throw-rule")).toBe("accepted");
  // What the reader made different this time has not been approved by anyone.
  expect(status(skill?.id ?? "")).toBe("pending");
});

test("a manual edit survives a second import of the same system", async () => {
  const first = await imported();
  const edited = { ...fragment.ruleEntries[0], summary: "Written by hand." };
  expect((await call("PUT", `${first}/entries/ruleEntries/frightened`, edited)).statusCode).toBe(204);
  const second = await imported();
  const entries = (await call("GET", `${second}/entries?list=ruleEntries`)).json();
  expect(entries.find((e: { id: string }) => e.id === "frightened")).toMatchObject({
    edited: true,
    status: "accepted",
    body: { summary: "Written by hand." },
  });
});

test("the admin, and only the admin, can open the uploaded book", async () => {
  const base = await imported();
  expect((await call("GET", `${base}/book`)).body).toBe("%PDF-1.7 test");
  expect((await call("GET", `${base}/book?edition=players`)).body).toBe("%PDF-1.7 players");
  expect((await app.inject(`${base}/book`)).statusCode).toBe(401);
});

test("GM entries can be taken in without being read", async () => {
  const base = await imported();
  const unsure = { ...fragment.ruleEntries[0], audience: "gm" };
  await call("PUT", `${base}/entries/ruleEntries/frightened`, unsure);
  await call("POST", `${base}/entries/ruleEntries/frightened/status`, { status: "pending" });
  expect((await call("POST", `${base}/accept-gm-unseen`)).json()).toEqual({ accepted: 2 });
  expect((await call("GET", `${base}/entries?status=pending&list=ruleEntries`)).json()).toHaveLength(1);
  // What is left is readable and undecided; one request takes it, and never a GM entry's content.
  expect((await call("POST", `${base}/accept-rest`)).statusCode).toBe(200);
  expect((await call("GET", `${base}/entries?status=pending`)).json()).toEqual([]);
});

test("a refused seed says nothing about what a GM entry is or refers to", async () => {
  const base = await imported();
  await call("POST", `${base}/accept-high`);
  await call("POST", `${base}/entries/pools/hit-points/status`, { status: "skipped" });
  await call("POST", `${base}/entries/entityTypes/creature/status`, { status: "skipped" });
  const { problems } = await refusal(base);
  expect(problems.at(-1)).toEqual({ code: "gm" });
  expect(problems.filter((p) => p["code"] === "gm")).toHaveLength(1);
  expect(JSON.stringify(problems)).not.toMatch(/marsh-wight|entities/);
});

test("leaves out the target of a reference when a GM entry has its id", async () => {
  const base = await imported();
  await call("PUT", `${base}/entries/attributes/nerve`, { label: "Nerve", audience: "gm" });
  await call("POST", `${base}/entries/attributes/nerve/status`, { status: "skipped" });
  await call("POST", `${base}/accept-high`);
  const { problems } = await refusal(base);
  expect(problems).toContainEqual({ code: "unknown-reference", list: "testCategories", id: "saving-throw" });
  expect(JSON.stringify(problems)).not.toContain("nerve");
});

test("a hidden entry carries no page, reason or body and no kind filter finds it", async () => {
  const base = await imported();
  await call("PUT", `${base}/entries/ruleEntries/frightened`, { ...fragment.ruleEntries[0], audience: "gm" });
  const all = (await call("GET", `${base}/entries`)).json() as Record<string, unknown>[];
  const hidden = all.find((e) => e["list"] === "ruleEntries" && e["audience"] === "gm");
  expect(hidden).toMatchObject({ reason: null, page: null, body: null });
  expect(hidden?.["id"]).not.toBe("frightened");
  const listed = async (query: string) =>
    ((await call("GET", `${base}/entries?${query}`)).json() as { id: string }[]).map((e) => e.id);
  expect(await listed("list=ruleEntries")).toEqual(["saving-throw-rule"]);
  expect(await listed("list=entities")).toEqual([]);
  expect(await listed("list=entities&revealGm=true")).toEqual(["marsh-wight"]);
  const one = (await call("GET", `${base}/entries/ruleEntries/frightened?revealGm=true`)).json();
  expect(one).toMatchObject({ page: 2, reason: "runs across a column" });
});

test("hidden entries are not placed by their kind", async () => {
  const base = await imported();
  const lists = ((await call("GET", `${base}/entries`)).json() as { confidence: string; audience: string }[])
    .filter((e) => e.confidence === "high");
  // Behind every readable entry of the same confidence, so its neighbours say nothing about it.
  expect(lists.at(-1)?.audience).toBe("gm");
});

test("keeps the file name for display only, and says whether there is a copy for players", async () => {
  const { id } = (await upload("%PDF-1.7 test", { cookie }, "..\\..\\Regelwerk Übersicht.pdf")).json();
  expect(await readdir(dataDir)).toEqual([`${id}.pdf`]);
  expect((await call("GET", "/api/admin/imports")).json()[0].fileName).toBe("Regelwerk Übersicht.pdf");
  expect((await call("GET", `/api/admin/imports/${id}`)).json()).toMatchObject({
    fileName: "Regelwerk Übersicht.pdf",
    playerEdition: true,
  });
});

test("says when a book has no copy for players", async () => {
  importer.playerEdition = async () => false;
  const { id } = (await upload("%PDF-1.7 test")).json();
  expect((await call("GET", `/api/admin/imports/${id}`)).json().playerEdition).toBe(false);
  expect((await call("GET", `/api/admin/imports/${id}/book?edition=players`)).statusCode).toBe(404);
});

test("one entry can be revealed on its own", async () => {
  const base = await imported();
  expect((await call("GET", `${base}/entries/entities/marsh-wight`)).json().body).toBeNull();
  expect((await call("GET", `${base}/entries/entities/marsh-wight?revealGm=true`)).json().body.label).toBe("Marsh Wight");
});

test("an import can be listed and removed with its files", async () => {
  const base = await imported();
  expect((await call("GET", "/api/admin/imports")).json()).toHaveLength(1);
  expect((await call("DELETE", base)).statusCode).toBe(204);
  expect(removed).toEqual(["j1"]);
  expect(await readdir(dataDir)).toEqual([]);
  expect((await call("GET", base)).statusCode).toBe(404);
});

test("removing a book removes the rulebook saved from it, once no campaign plays with that game", async () => {
  const base = await imported();
  await call("PUT", `${base}/entries/ruleEntries/frightened`, {
    ...fragment.ruleEntries.find((e: { id: string }) => e.id === "frightened"),
    summary: "OWN-WORDING",
  });
  for (const step of ["accept-high", "accept-gm-unseen", "accept-rest"]) await call("POST", `${base}/${step}`);
  const { systemId } = (await call("POST", `${base}/seed`)).json() as { systemId: string };
  const campaign = (await call("POST", "/api/campaigns", { name: "Reading", systemId, password: "the lantern road" })).json() as { id: string };

  const refused = await call("DELETE", base);
  expect(refused.statusCode).toBe(409);
  expect(refused.json().error).toContain("A campaign plays");
  expect(removed).toEqual([]);
  expect((await call("GET", base)).statusCode).toBe(200);

  await call("DELETE", `/api/admin/campaigns/${campaign.id}`);
  expect((await call("DELETE", base)).statusCode).toBe(204);
  for (const table of ["definitions", "systems", "seeds", "entry_edits", "draft_entries"]) {
    expect((await db.query(`SELECT 1 FROM ${table}`)).rows, table).toEqual([]);
  }
});

test("unknown jobs and entries are not found", async () => {
  expect((await call("GET", "/api/admin/imports/nope")).statusCode).toBe(404);
  const base = await imported();
  expect((await call("POST", `${base}/entries/pools/nope/status`, { status: "accepted" })).statusCode).toBe(404);
  expect((await call("PUT", `${base}/entries/nonsense/x`, {})).statusCode).toBe(404);
});

test("a seated phone reads the player edition of its campaign's book, never the full one", async () => {
  const base = await imported();
  await call("POST", `${base}/accept-high`);
  await call("POST", `${base}/accept-rest`);
  const { systemId } = (await call("POST", `${base}/seed`)).json() as { systemId: string };

  expect((await app.inject("/api/table/book")).statusCode).toBe(401);
  const created = await call("POST", "/api/campaigns", { name: "Reading", systemId, password: "the lantern road" });
  const cookie = `hireling_table=${created.cookies.find((c) => c.name === "hireling_table")?.value}`;
  const book = await app.inject({ url: "/api/table/book", headers: { cookie } });
  expect(book.statusCode).toBe(200);
  expect(book.body).toBe("%PDF-1.7 players");
  const at = await app.inject({ url: "/api/table/book?page=3", headers: { cookie } });
  expect(at.statusCode).toBe(302);
  expect(at.headers["location"]).toMatch(/^\/api\/table\/book#page=\d+$/);

  // A version that did not come from an import has no book, whatever else was uploaded for its system.
  await db.query("DELETE FROM seeds");
  expect((await app.inject({ url: "/api/table/book", headers: { cookie } })).statusCode).toBe(404);
});

test("the list of imports says which books were saved", async () => {
  const base = await imported();
  const saved = async () => ((await call("GET", "/api/admin/imports")).json() as { saved: boolean }[]).map((i) => i.saved);
  expect(await saved()).toEqual([false]);
  await call("POST", `${base}/accept-high`);
  await call("POST", `${base}/accept-rest`);
  await call("POST", `${base}/seed`);
  expect(await saved()).toEqual([true]);
});

const profileForm = (content: string) => ({
  headers: { "content-type": "multipart/form-data; boundary=p" },
  payload: `--p\r\nContent-Disposition: form-data; name="file"; filename="p.yaml"\r\n\r\n${content}\r\n--p--\r\n`,
});

test("an uploaded profile is listed with the built-in ones, replaced by another of its id and deleted", async () => {
  const send = async (content: string) =>
    app.inject({
      method: "POST",
      url: "/api/admin/import/profiles",
      ...profileForm(content),
      headers: { cookie, ...profileForm(content).headers },
    });
  const list = async () =>
    (await call("GET", "/api/admin/import/profiles")).json();

  expect((await send("id: my-book")).json()).toEqual({ id: "my-book", name: "My Book" });
  expect((await send("id: my-book")).statusCode).toBe(201);
  expect(await list()).toEqual([
    { id: "synthetic", name: "Synthetic" },
    { id: "my-book", name: "My Book", own: true },
  ]);

  const refused = await send("broken");
  expect(refused.statusCode).toBe(422);
  expect(refused.json()).toEqual({ error: "This profile cannot be used.", problems: ["layout: Field required"] });
  expect((await send("x".repeat(70_000))).statusCode).toBe(413);

  await upload("%PDF-1.7 test");
  expect(sent).toEqual([{ profile: "synthetic", own: undefined }]);
  await app.inject({
    method: "POST",
    url: "/api/admin/imports",
    headers: { cookie, "content-type": "multipart/form-data; boundary=j" },
    payload: `--j\r\nContent-Disposition: form-data; name="profile"\r\n\r\nmy-book\r\n--j\r\nContent-Disposition: form-data; name="file"; filename="b.pdf"\r\n\r\n%PDF-1.7 b\r\n--j--\r\n`,
  });
  expect(sent[1]).toEqual({ profile: "my-book", own: "id: my-book" });

  expect((await call("DELETE", "/api/admin/import/profiles/my-book")).statusCode).toBe(204);
  expect((await call("DELETE", "/api/admin/import/profiles/my-book")).statusCode).toBe(404);
  expect(await list()).toEqual([{ id: "synthetic", name: "Synthetic" }]);
});

test("only the admin reaches the profiles", async () => {
  for (const [method, url] of [
    ["POST", "/api/admin/import/profiles"],
    ["DELETE", "/api/admin/import/profiles/my-book"],
  ] as const) {
    expect((await app.inject({ method, url })).statusCode).toBe(401);
  }
});

test("removes the files of an import even while the importer is down", async () => {
  const base = await imported();
  expect(await readdir(dataDir)).not.toEqual([]);
  importer.remove = async () => {
    throw new TypeError("fetch failed");
  };
  expect((await call("DELETE", base)).statusCode).toBe(204);
  expect(await readdir(dataDir)).toEqual([]);
});

test("refuses a profile that would file a book under a system read from elsewhere", async () => {
  await createSystemStore(db).save(fragment);
  importer.checkProfile = async () => ({ id: fragment.system.id, name: "Home rules" });
  const body = '--p\r\nContent-Disposition: form-data; name="file"; filename="p.yaml"\r\n\r\nid: x\r\n--p--\r\n';
  const answer = await app.inject({
    method: "POST",
    url: "/api/admin/import/profiles",
    headers: { cookie, "content-type": "multipart/form-data; boundary=p" },
    payload: body,
  });
  expect(answer.statusCode).toBe(409);
});

test("an accept of the sure entries can be taken back, without naming a GM entry", async () => {
  const base = await imported();
  const sure = draft.entries.length - 1;
  await call("POST", `${base}/entries/ruleEntries/frightened/status`, { status: "skipped" });
  const done = (await call("POST", `${base}/accept-high`)).json() as { accepted: number; entries: { list: string; id: string }[] };
  expect(done.entries).toHaveLength(sure);
  expect(JSON.stringify(done)).not.toMatch(/marsh-wight/);
  expect((await call("POST", `${base}/unaccept`, { entries: done.entries })).statusCode).toBe(204);
  expect((await call("GET", base)).json().counts).toEqual({ pending: sure, accepted: 0, skipped: 1 });
});

test("only the admin takes an accept back, and only what is still accepted", async () => {
  const base = await imported();
  const { entries } = (await call("POST", `${base}/accept-high`)).json() as { entries: { list: string; id: string }[] };
  const url = `${base}/unaccept`;
  expect((await app.inject({ method: "POST", url, payload: { entries } })).statusCode).toBe(401);
  const [first] = entries;
  await call("POST", `${base}/entries/${first?.list}/${first?.id}/status`, { status: "skipped" });
  await call("POST", url, { entries });
  expect((await call("GET", base)).json().counts).toMatchObject({ accepted: 0, skipped: 1 });
});

test("an import keeps its profile's name after the profile is deleted", async () => {
  await db.query("INSERT INTO book_profiles (id, name, content) VALUES ('synthetic', 'My Book', 'id: synthetic')");
  await imported();
  await call("DELETE", "/api/admin/import/profiles/synthetic");
  expect((await call("GET", "/api/admin/imports")).json()).toMatchObject([{ profileName: "My Book" }]);
});

test("a shipped profile's name is kept too", async () => {
  await imported();
  expect((await call("GET", "/api/admin/imports")).json()).toMatchObject([{ profileName: "Synthetic" }]);
});

test("derived values of a draft are in the seeded system", async () => {
  const [attribute] = draft.definition["attributes"] as { id: string }[];
  const derived = [{ id: "guard", label: "Guard", formula: { terms: [{ attribute: attribute?.id }] } }];
  importer.draft = async () => ({
    ...draft,
    definition: { ...draft.definition, derived } as unknown as typeof draft.definition,
    entries: [...draft.entries, { list_name: "derived", id: "guard", confidence: "high" }],
  });
  const base = await imported();
  await call("POST", `${base}/accept-high`);
  const entries = (await call("GET", `${base}/entries`)).json() as { list: string; id: string; status: string }[];
  for (const entry of entries.filter((e) => e.status === "pending")) {
    await call("POST", `${base}/entries/${entry.list}/${entry.id}/status`, { status: "accepted" });
  }
  const { systemId, version } = (await call("POST", `${base}/seed`)).json() as { systemId: string; version: number };
  const { rows } = await db.query<{ body: { derived?: unknown } }>(
    "SELECT body FROM definitions WHERE system_id = $1 AND version = $2",
    [systemId, version],
  );
  expect(rows[0]?.body.derived).toEqual(derived);
});

describe("goals read from a book", () => {
  const original = JSON.parse(readFileSync(new URL("../../../fixtures/systems/d20-fragment.json", import.meta.url), "utf8"));
  const withGoals = (): ImportDraft => ({
    ...draft,
    definition: { ...fragment, goal: original.goal, goalTables: original.goalTables },
    entries: [...draft.entries, { list_name: "goalTables", id: "warden-vows", confidence: "check", reason: "no row for 3", page: 4 }],
    missing_goal_values: ["Reed Walker"],
  });
  const seeded = async (base: string) => {
    await call("POST", `${base}/accept-high`);
    const entries = (await call("GET", `${base}/entries`)).json() as { list: string; id: string; status: string }[];
    for (const entry of entries.filter((e) => e.status === "pending")) {
      await call("POST", `${base}/entries/${entry.list}/${entry.id}/status`, { status: "accepted" });
    }
    const { systemId, version } = (await call("POST", `${base}/seed`)).json() as { systemId: string; version: number };
    const { rows } = await db.query<{ body: Record<string, unknown> }>(
      "SELECT body FROM definitions WHERE system_id = $1 AND version = $2",
      [systemId, version],
    );
    return rows[0]?.body;
  };

  test("the goal kind and its tables are in the seeded system", async () => {
    importer.draft = async () => withGoals();
    const body = await seeded(await imported());
    expect(body?.["goal"]).toEqual(original.goal);
    expect(body?.["goalTables"]).toEqual(original.goalTables);
  });

  test("a goal table is listed with its doubt, and the values without a table are told", async () => {
    importer.draft = async () => withGoals();
    const base = await imported();
    const [table] = (await call("GET", `${base}/entries?list=goalTables`)).json() as { id: string; confidence: string; reason: string }[];
    expect(table).toMatchObject({ id: "warden-vows", confidence: "check", reason: "no row for 3" });
    expect((await call("GET", base)).json()).toMatchObject({ goal: { label: "Vow" }, missingGoalValues: ["Reed Walker"] });
  });

  test("a book without a goal tells none", async () => {
    const base = await imported();
    const job = (await call("GET", base)).json();
    expect(job.goal).toBeNull();
    expect(job.missingGoalValues).toEqual([]);
    expect((await seeded(base))?.["goal"]).toBeUndefined();
  });

  test.each([
    ["the reviewer leaves out its pool", "pools", "spell-slots"],
    ["the reviewer leaves out its card field", "cardFields", "calling"],
  ])("is left out with its tables when %s", async (_name, list, id) => {
    // Nothing else may name the pool, or the save is refused for that instead.
    const changed = withGoals();
    changed.definition = {
      ...changed.definition,
      entityTypes: (fragment.entityTypes as { pools: string[] }[]).map((type) => ({
        ...type,
        pools: type.pools.filter((pool) => pool !== "spell-slots"),
      })),
      abilities: [],
    };
    importer.draft = async () => changed;
    const base = await imported();
    await call("POST", `${base}/entries/${list}/${id}/status`, { status: "skipped" });
    const body = await seeded(base);
    expect(body).toBeDefined();
    expect(body?.["goal"]).toBeUndefined();
    expect(body?.["goalTables"]).toBeUndefined();
  });

  test("is left out with its tables when its pool is the GM's", async () => {
    const changed = withGoals();
    const pools = structuredClone(fragment.pools) as { id: string; scope: string; role: string }[];
    const pool = pools.find(({ id }) => id === "spell-slots");
    Object.assign(pool ?? {}, { scope: "gm", role: "gm" });
    changed.definition = { ...changed.definition, pools };
    importer.draft = async () => changed;
    const body = await seeded(await imported());
    expect(body).toBeDefined();
    expect(body?.["goal"]).toBeUndefined();
    expect(body?.["goalTables"]).toBeUndefined();
  });

  test("the goal kind follows a second import, and an edited table keeps its rows", async () => {
    importer.draft = async () => withGoals();
    const first = await imported();
    const edited = { ...original.goalTables[0], rows: [{ roll: 1, text: "Written by hand." }] };
    expect((await call("PUT", `${first}/entries/goalTables/warden-vows`, edited)).statusCode).toBe(204);
    const changed = withGoals();
    (changed.definition as unknown as { goal: { die: number } }).goal = { ...original.goal, die: 8 };
    importer.draft = async () => changed;
    const second = await imported();
    expect((await call("GET", `${second}/entries?list=goalTables`)).json()).toMatchObject([
      { id: "warden-vows", edited: true, status: "accepted", body: { rows: [{ roll: 1, text: "Written by hand." }] } },
    ]);
    expect((await seeded(second))?.["goal"]).toMatchObject({ die: 8 });
  });
});
