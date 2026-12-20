import { existsSync } from "node:fs";
import type { Connect, Plugin } from "vite";

/**
 * For development and the browser checks: `DESIGN=<name>` serves that folder of `public/designs` as the
 * design in use. A server install does the same when its web container starts (`design.sh`). Nothing in
 * an address or in the page can choose a design.
 */
export function serveDesign(name = process.env.DESIGN): Plugin {
  if (!name) return { name: "serve-design" };
  if (!/^[a-z0-9-]+$/.test(name) || !existsSync(new URL(`./public/designs/${name}/design.css`, import.meta.url))) {
    throw new Error(`DESIGN=${name}: there is no apps/web/public/designs/${name}/design.css`);
  }
  const redirect: Connect.NextHandleFunction = (request, _response, next) => {
    request.url = request.url?.replace(/^\/design\//, `/designs/${name}/`);
    next();
  };
  return {
    name: "serve-design",
    configureServer: (server) => void server.middlewares.use(redirect),
    configurePreviewServer: (server) => void server.middlewares.use(redirect),
  };
}
