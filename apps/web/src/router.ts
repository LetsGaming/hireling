import { arrival } from "./arrival";
import { nextTick } from "vue";
import { createRouter, createWebHistory, type RouterHistory } from "vue-router";
import { adminApi } from "./admin/api";
import { safeNext } from "./admin/next";
import AdminHomeView from "./admin/views/AdminHomeView.vue";
import CampaignView from "./admin/views/CampaignView.vue";
import CharactersView from "./admin/views/CharactersView.vue";
import ImportView from "./admin/views/ImportView.vue";
import InviteView from "./admin/views/InviteView.vue";
import PasswordView from "./admin/views/PasswordView.vue";
import ProgressView from "./admin/views/ProgressView.vue";
import ReviewView from "./admin/views/ReviewView.vue";
import SetupView from "./admin/views/SetupView.vue";
import SignInView from "./admin/views/SignInView.vue";
import SystemsView from "./admin/views/SystemsView.vue";
import UnreachableView from "./admin/views/UnreachableView.vue";
import AdventureSceneView from "./table/views/AdventureSceneView.vue";
import AdventureView from "./table/views/AdventureView.vue";
import CharacterSheetView from "./table/views/CharacterSheetView.vue";
import ChoicesView from "./table/views/ChoicesView.vue";
import ClaimView from "./table/views/ClaimView.vue";
import EditView from "./table/views/EditView.vue";
import GmView from "./table/views/GmView.vue";
import GiveUpView from "./table/views/GiveUpView.vue";
import EnemyAddView from "./table/views/EnemyAddView.vue";
import HandoverView from "./table/views/HandoverView.vue";
import PastSessionView from "./table/views/PastSessionView.vue";
import SceneNewView from "./table/views/SceneNewView.vue";
import ScenesView from "./table/views/ScenesView.vue";
import SessionEndView from "./table/views/SessionEndView.vue";
import SessionStartView from "./table/views/SessionStartView.vue";
import SessionView from "./table/views/SessionView.vue";
import JoinView from "./table/views/JoinView.vue";
import JournalView from "./table/views/JournalView.vue";
import LeaveView from "./table/views/LeaveView.vue";
import NewCampaignView from "./table/views/NewCampaignView.vue";
import PartyView from "./table/views/PartyView.vue";
import PlayView from "./table/views/PlayView.vue";
import RuleEditView from "./table/views/RuleEditView.vue";
import RulesView from "./table/views/RulesView.vue";
import SavedView from "./table/views/SavedView.vue";
import RuleView from "./table/views/RuleView.vue";
import SettingsView from "./table/views/SettingsView.vue";
import ShareView from "./table/views/ShareView.vue";
import StartView from "./table/views/StartView.vue";

export function createAppRouter(history: RouterHistory = createWebHistory()) {
  const router = createRouter({
    history,
    // A change of the query alone, like picking an entry of a list, keeps the place on the page.
    scrollBehavior: (to, from, saved) => saved ?? (to.path === from.path ? false : { top: 0 }),
    routes: [
      { path: "/", name: "home", component: StartView, meta: { title: "Start" } },
      { path: "/join", component: JoinView, meta: { title: "Join a table" } },
      { path: "/claim", component: ClaimView, meta: { title: "Choose your character" } },
      { path: "/campaigns/new", component: NewCampaignView, meta: { title: "Start a campaign" } },
      { path: "/play", component: PlayView, meta: { seat: "player", title: "Sheet" } },
      { path: "/character", component: CharacterSheetView, meta: { seat: "player", title: "Skills and gear" } },
      { path: "/choices", component: ChoicesView, meta: { seat: "player", title: "Choices" } },
      { path: "/party", component: PartyView, meta: { title: "Party" } },
      { path: "/rules", component: RulesView, meta: { title: "Rules" } },
      { path: "/rules-add", component: RuleEditView, meta: { title: "Add a rule" } },
      { path: "/rules/:id", component: RuleView, meta: { title: "Rule" } },
      { path: "/rules/:id/edit", component: RuleEditView, meta: { title: "Edit a rule" } },
      { path: "/edit", component: EditView, meta: { title: "Change the sheet" } },
      { path: "/share", component: ShareView, meta: { seat: "player", title: "What I share" } },
      { path: "/journal", component: JournalView, meta: { title: "Journal" } },
      { path: "/saved", component: SavedView, meta: { title: "Saved names" } },
      { path: "/gm", component: GmView, meta: { seat: "gm", title: "Table" } },
      { path: "/journal/:number(\\d+)", component: PastSessionView, meta: { title: "Past session" } },
      { path: "/session", component: SessionView, meta: { title: "Session" } },
      { path: "/session/end", component: SessionEndView, meta: { title: "End session" } },
      { path: "/session/start", component: SessionStartView, meta: { title: "Start session" } },
      { path: "/scenes", component: ScenesView, meta: { title: "Scenes" } },
      { path: "/scenes/new", component: SceneNewView, meta: { title: "New scene" } },
      { path: "/adventure", component: AdventureView, meta: { seat: "gm", title: "Adventure" } },
      { path: "/adventure/:index(\\d+)", component: AdventureSceneView, props: true, meta: { seat: "gm", title: "Adventure scene" } },
      { path: "/enemies/add", component: EnemyAddView, meta: { seat: "gm", title: "Add enemies" } },
      { path: "/leave/handover", component: HandoverView, meta: { seat: "gm", title: "Hand over" } },
      { path: "/settings", component: SettingsView, meta: { title: "Settings" } },
      { path: "/leave", component: LeaveView, meta: { title: "Leave" } },
      { path: "/leave/free", component: GiveUpView, meta: { title: "Leave" } },
      { path: "/admin", name: "admin", component: AdminHomeView, meta: { gate: "admin", title: "Admin" } },
      { path: "/admin/password", name: "password", component: PasswordView, meta: { gate: "admin", title: "Change the password" } },
      { path: "/admin/invite", name: "invite", component: InviteView, meta: { gate: "admin", title: "Invite code" } },
      { path: "/admin/campaigns/:id", name: "campaign", component: CampaignView, props: true, meta: { gate: "admin", title: "Manage a campaign" } },
      { path: "/admin/setup", name: "setup", component: SetupView, meta: { gate: "setup", title: "Set up this server" } },
      { path: "/admin/sign-in", name: "sign-in", component: SignInView, meta: { gate: "sign-in", title: "Admin sign-in" } },
      { path: "/admin/unreachable", name: "unreachable", component: UnreachableView, meta: { title: "Server not reachable" } },
      { path: "/admin/import", name: "import", component: ImportView, meta: { gate: "admin", title: "Add a rulebook" } },
      { path: "/admin/systems", name: "systems", component: SystemsView, meta: { gate: "admin", title: "Try without a book" } },
      { path: "/admin/characters", name: "characters", component: CharactersView, meta: { gate: "admin", title: "Import character sheets" } },
      { path: "/admin/imports/:id", name: "progress", component: ProgressView, props: true, meta: { gate: "admin", title: "Reading the book" } },
      { path: "/admin/imports/:id/review", name: "review", component: ReviewView, props: true, meta: { gate: "admin", title: "Review the book" } },
      { path: "/:rest(.*)*", redirect: { path: "/", query: { missing: "1" } } },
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
    return gate === "admin" ? true : (safeNext(to.query["next"]) ?? { name: "admin" });
  });

  router.afterEach((to) => {
    // The server-side render in the tests has no document.
    if (typeof document === "undefined") return;
    document.title = `${String(to.meta["title"])} | Hireling`;
    // The heading names the rule, session or campaign shown, which the address-bound title cannot.
    void nextTick(() => {
      const heading = document.querySelector("h1")?.textContent?.replace(/\s+/g, " ").trim();
      if (heading && router.currentRoute.value === to) document.title = `${heading} | Hireling`;
    });
  });

  // A new screen starts at its heading, unless it put the focus somewhere itself. Not on the first load.

  router.afterEach((to, from) => {
    arrival.inApp = from.matched.length > 0;

    if (to.path === from.path || from.matched.length === 0) return;

    void nextTick(() => {

      if (document.activeElement === document.body) document.querySelector<HTMLElement>("h1")?.focus();

    });

  });

  return router;
}
