// Loads the invented books of fixtures/standin into a running stack: the core book as a system, then one
// campaign with the adventure, the guide, the handouts and the six premade characters. Usage:
//   ADMIN_PASSWORD=... CAMPAIGN_PASSWORD=... node scripts/seed-standin.mjs http://localhost:8080
// A stack that was never set up also needs SETUP_CODE, the code the api prints when it first starts.
// CAMPAIGN_PASSWORD becomes the GM password of the campaign. Whoever runs the game gets it, so it must
// not be the admin password.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const base = process.argv[2] ?? "http://localhost:8080";
const password = process.env.ADMIN_PASSWORD;
assert.ok(password, "ADMIN_PASSWORD is not set");
const gmPassword = process.env.CAMPAIGN_PASSWORD;
assert.ok(gmPassword, "CAMPAIGN_PASSWORD is not set");
assert.notEqual(gmPassword, password, "CAMPAIGN_PASSWORD must differ from ADMIN_PASSWORD");
const books = new URL("../fixtures/standin/", import.meta.url);
let cookie = "";

async function call(method, path, body) {
  const json = body !== undefined && !(body instanceof FormData);
  const response = await fetch(new URL(path, base), {
    method,
    headers: { cookie, ...(json ? { "content-type": "application/json" } : {}) },
    ...(body === undefined ? {} : { body: json ? JSON.stringify(body) : body }),
  });
  assert.ok(response.ok, `${method} ${path} answered ${response.status}: ${await response.clone().text()}`);
  const set = response.headers.getSetCookie();
  if (set.length > 0) {
    const jar = new Map(cookie.split("; ").filter(Boolean).map((entry) => entry.split(/=(.*)/s)));
    for (const entry of set) jar.set(...entry.split(";")[0].split(/=(.*)/s));
    cookie = [...jar].map(([name, value]) => `${name}=${value}`).join("; ");
  }
  return response;
}

async function upload(path, file, fields) {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.set(name, value);
  form.set("file", new Blob([await readFile(new URL(file, books))], { type: "application/pdf" }), file);
  return (await call("POST", path, form)).json();
}

if (process.env.SETUP_CODE) await call("POST", "/api/admin/setup", { code: process.env.SETUP_CODE, password });
else await call("POST", "/api/admin/login", { password });

const { id } = await upload("/api/admin/imports", "core-book.pdf", { profile: "standin" });
let job;
for (let attempt = 0; attempt < 600; attempt++) {
  job = await (await call("GET", `/api/admin/imports/${id}`)).json();
  if (job.status === "done" || job.status === "failed") break;
  await new Promise((resolve) => setTimeout(resolve, 1000));
}
assert.equal(job.status, "done", `import ${job.status}: ${job.error}`);
await call("POST", `/api/admin/imports/${id}/accept-high`);
await call("POST", `/api/admin/imports/${id}/accept-gm-unseen`);
const pending = await (await call("GET", `/api/admin/imports/${id}/entries?status=pending`)).json();
for (const entry of pending) {
  await call("POST", `/api/admin/imports/${id}/entries/${entry.list}/${entry.id}/status`, { status: "accepted" });
}
const seeded = await (await call("POST", `/api/admin/imports/${id}/seed`)).json();
console.log(`seed-standin: system ${seeded.systemId}, version ${seeded.version}`);

const campaign = await (
  await call("POST", "/api/campaigns", {
    name: "The Watered Oil",
    systemId: seeded.systemId,
    password: gmPassword,
  })
).json();
const place = `/api/admin/campaigns/${campaign.id}`;
const adventure = await upload(`${place}/adventure`, "adventure.pdf", { profile: "standin-adventure" });
const guide = await upload(`${place}/documents`, "guide.pdf", { profile: "standin-setting", name: "The Saltmarsh Guide" });
const rules = await upload(`${place}/documents`, "handouts.pdf", { profile: "standin-variant", name: "Hard Winter Rules" });
const read = await upload(`${place}/characters/import`, "premade-characters.pdf", { profile: "standin" });
await call("POST", `/api/admin/character-imports/${read.id}/commit`, {});

console.log(`seed-standin: campaign "The Watered Oil", room code ${campaign.roomCode}`);
console.log(`seed-standin: adventure ${JSON.stringify(adventure)}`);
console.log(`seed-standin: guide ${guide.sections} sections, handouts ${rules.sections} sections`);
console.log(`seed-standin: characters ${read.characters.map((character) => character.name).join(", ")}`);
