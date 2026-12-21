import type { Route } from "@playwright/test";

/** A stand-in for a book's picture: wide art and a tall figure. */
export const PICTURES = [
  { id: "wide", page: 3, width: 900, height: 420 },
  { id: "tall", page: 4, width: 360, height: 900 },
];

export function picture(route: Route): Promise<void> {
  const { width, height } = PICTURES.find(({ id }) => new URL(route.request().url()).pathname.endsWith(id)) ?? { width: 100, height: 100 };
  const body = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#7a7266"/></svg>`;
  return route.fulfill({ contentType: "image/svg+xml", body });
}
