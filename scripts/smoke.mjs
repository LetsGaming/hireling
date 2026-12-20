// Drives a running stack the way an admin would, with the synthetic book. Usage:
//   SETUP_CODE=... node scripts/smoke.mjs http://localhost:8080
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const base = process.argv[2] ?? "http://localhost:8080";
const code = process.env.SETUP_CODE;
assert.ok(code, "SETUP_CODE is not set");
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
  if (set.length > 0) cookie = set.map((entry) => entry.split(";")[0]).join("; ");
  return response;
}

await call("POST", "/api/admin/setup", { code, password: "smoke test password" });

const form = new FormData();
form.set("profile", "synthetic");
const book = await readFile(new URL("../fixtures/synthetic/rules-book.pdf", import.meta.url));
form.set("file", new Blob([book], { type: "application/pdf" }), "rules-book.pdf");
const { id } = await (await call("POST", "/api/admin/imports", form)).json();

let job;
for (let attempt = 0; attempt < 60; attempt++) {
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
assert.equal(seeded.version, 1);

const edition = await (await call("GET", `/api/admin/imports/${id}/book?edition=players`)).arrayBuffer();
assert.equal(Buffer.from(edition).subarray(0, 5).toString(), "%PDF-");

console.log(`smoke: imported ${job.counts.pending + job.counts.accepted} entries and seeded ${seeded.systemId}`);

// One player alone: a campaign, a character of their own, and the live connection a browser opens.
await call("POST", "/api/campaigns", { name: "Smoke", systemId: seeded.systemId, password: "smoke test password" });
const definition = await (await call("GET", "/api/table/definition")).json();
const pools = Object.fromEntries(definition.pools.filter((p) => p.scope === "entity").map((p) => [p.id, p.max ?? 5]));
await call("POST", "/api/table/claim", { playerName: "Smoke", newCharacter: { name: "Solo", pools } });
const first = await new Promise((resolve, reject) => {
  const url = new URL("/api/table/socket", base);
  url.protocol = url.protocol.replace("http", "ws");
  // A browser sends its origin, and the server refuses one that does not match the address it was reached by.
  const socket = new WebSocket(url, { headers: { cookie, origin: new URL(base).origin } });
  const give = setTimeout(() => reject(new Error("the live connection sent nothing")), 10_000);
  socket.addEventListener("message", ({ data }) => {
    clearTimeout(give);
    socket.close();
    resolve(JSON.parse(data));
  });
  socket.addEventListener("close", ({ code: closed, reason }) => {
    clearTimeout(give);
    reject(new Error(`the live connection was closed: ${closed} ${reason}`));
  });
});
assert.equal(first.view?.characters.length, 1, "the new character is not at the table");
console.log("smoke: a player alone joins and receives the table");


// Nothing is named as a proxy here, so an address a client claims for itself must not buy it a fresh limit.
const attempts = [];
for (let n = 1; n <= 12; n++) {
  const response = await fetch(new URL("/api/join", base), {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": `203.0.113.${n}` },
    body: JSON.stringify({ roomCode: "NOPE23" }),
  });
  attempts.push(response.status);
}
if (!attempts.includes(429)) throw new Error(`a forged address was believed: ${attempts.join(" ")}`);
console.log("smoke: a forged client address does not reset the join limit");
