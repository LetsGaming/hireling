import { createRouter, createWebHistory, type RouterHistory } from "vue-router";
import { adminApi } from "./admin/api";
import { safeNext } from "./admin/next";
import HomeView from "./admin/views/HomeView.vue";
import ImportView from "./admin/views/ImportView.vue";
import ProgressView from "./admin/views/ProgressView.vue";
import ReviewView from "./admin/views/ReviewView.vue";
import SetupView from "./admin/views/SetupView.vue";
import SignInView from "./admin/views/SignInView.vue";
import UnreachableView from "./admin/views/UnreachableView.vue";

export function createAppRouter(history: RouterHistory = createWebHistory()) {
  const router = createRouter({
    history,
    routes: [
      { path: "/", name: "home", component: HomeView, meta: { title: "Start" } },
      { path: "/admin", redirect: { name: "import" } },
      { path: "/admin/setup", name: "setup", component: SetupView, meta: { gate: "setup", title: "Set up this instance" } },
      { path: "/admin/sign-in", name: "sign-in", component: SignInView, meta: { gate: "sign-in", title: "Admin sign-in" } },
      { path: "/admin/unreachable", name: "unreachable", component: UnreachableView, meta: { title: "Server not reachable" } },
      { path: "/admin/import", name: "import", component: ImportView, meta: { gate: "admin", title: "Upload a rulebook" } },
      { path: "/admin/imports/:id", name: "progress", component: ProgressView, props: true, meta: { gate: "admin", title: "Reading the book" } },
      { path: "/admin/imports/:id/review", name: "review", component: ReviewView, props: true, meta: { gate: "admin", title: "Review the draft" } },
      { path: "/:rest(.*)*", redirect: "/" },
    ],
  });

  router.beforeEach(async (to, from) => {
    const gate = to.meta["gate"];
    // A change of query alone stays on the page; its own requests notice a lapsed session.
    if (!gate || to.path === from.path) return true;
    let state;
    try {
      state = await adminApi.state();
    } catch {
      return { name: "unreachable", query: { next: to.fullPath } };
    }
    if (!state.hasAdmin) return gate === "setup" ? true : { name: "setup" };
    if (!state.signedIn) {
      if (gate === "sign-in") return true;
      return { name: "sign-in", query: gate === "admin" ? { next: to.fullPath } : {} };
    }
    return gate === "admin" ? true : (safeNext(to.query["next"]) ?? { name: "import" });
  });

  router.afterEach((to) => {
    // The server-side render in the tests has no document.
    if (typeof document !== "undefined") document.title = `${String(to.meta["title"])} | Hireling`;
  });

  return router;
}
