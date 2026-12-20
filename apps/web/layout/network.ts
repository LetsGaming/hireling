import type { Page } from "@playwright/test";

/** A screen opened under this name is served as under a network address, where the QR code to join is offered. */
export const NETWORK = "https://table.test";

export async function serveByNetworkName(page: Page) {
  await page.route(`${NETWORK}/**`, async (route) => {
    const response = await route.fetch({ url: route.request().url().replace(NETWORK, `http://localhost:${process.env.LAYOUT_PORT ?? 4316}`) });
    await route.fulfill({ response });
  });
}
