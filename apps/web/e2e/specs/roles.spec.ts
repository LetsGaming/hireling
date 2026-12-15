import { expect, type Role, test } from "../fixtures/auth.ts";

const screens: [Role, string, RegExp][] = [
  ["admin", "/admin", /^Admin$/],
  ["gm", "/gm", /^Roles \d+$/],
  ["wren", "/play", /Wren/],
  ["osk", "/play", /Osk/],
  ["adminGm", "/admin", /^Admin$/],
  ["adminGm", "/gm", /^Roles \d+$/],
  ["adminWren", "/admin", /^Admin$/],
  ["adminWren", "/play", /Wren/],
];

for (const [role, route, heading] of screens) {
  test(`${role} is signed in on ${route}`, async ({ as }) => {
    const page = await as(role);
    await page.goto(route);
    await expect(page).toHaveURL(new RegExp(`${route}$`));
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(heading);
  });
}

test("a seat opens no admin screen", async ({ as }) => {
  const page = await as("gm");
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/sign-in/);
});
