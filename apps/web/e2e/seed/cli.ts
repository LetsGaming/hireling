// Seeds a running instance and writes one browser storage state per role.
//   SETUP_CODE=... tsx e2e/seed/cli.ts http://localhost:8190 <output directory> <label>...
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { type Actor, admin, call, seedTable } from "./table.ts";

const [base = "http://localhost:8190", out = "e2e/.auth", ...labels] = process.argv.slice(2);
const asAdmin = await admin(base, process.env.SETUP_CODE);

for (const id of ["emberdeep", "srd-5-2-1"]) {
  const listed = (await (await call(base, asAdmin, "GET", "/api/systems")).json()) as { id: string }[];
  if (listed.some((system) => system.id === id)) continue;
  const response =
    id === "emberdeep"
      ? await call(
          base,
          asAdmin,
          "POST",
          "/api/admin/systems",
          JSON.parse(await readFile(new URL("../../../../fixtures/systems/d20-fragment.json", import.meta.url), "utf8")),
        )
      : await call(base, asAdmin, "POST", `/api/admin/systems/bundled/${id}`);
  if (!response.ok) throw new Error(`installing ${id}: ${response.status} ${await response.text()}`);
}

const state = (...actors: (Actor | null)[]) => ({
  cookies: actors
    .flatMap((actor) => (actor ? actor.cookie.split("; ") : []))
    .filter(Boolean)
    .map((pair) => ({
      name: pair.slice(0, pair.indexOf("=")),
      value: pair.slice(pair.indexOf("=") + 1),
      domain: new URL(base).hostname,
      path: "/api",
      expires: -1,
      httpOnly: true,
      secure: false,
      sameSite: "Strict",
    })),
  origins: [],
});

for (const label of labels.length > 0 ? labels : ["main"]) {
  const table = await seedTable(base, asAdmin, { name: `Seeded ${label}` });
  const solo = await seedTable(base, asAdmin, { name: `No GM ${label}`, withGm: false });
  const srd = await seedTable(base, asAdmin, { name: `SRD ${label}`, systemId: "srd-5-2-1" });
  const directory = join(out, label);
  await mkdir(directory, { recursive: true });
  const files: Record<string, unknown> = {
    admin: state(asAdmin),
    gm: state(table.gm),
    wren: state(table.wren),
    osk: state(table.osk),
    "admin-gm": state(asAdmin, table.gm),
    "admin-wren": state(asAdmin, table.wren),
    "solo-wren": state(solo.wren),
    "solo-osk": state(solo.osk),
    "srd-gm": state(srd.gm),
    "srd-wren": state(srd.wren),
    tables: { main: table, solo, srd },
  };
  for (const [name, content] of Object.entries(files)) {
    await writeFile(join(directory, `${name}.json`), JSON.stringify(content, null, 2));
  }
  console.log(`seeded ${label}: room ${table.roomCode}, no-GM ${solo.roomCode}, SRD ${srd.roomCode}`);
}
