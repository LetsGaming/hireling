import { arrival } from "./arrival";
import { nextTick } from "vue";
import { createRouter, createWebHistory, type RouterHistory } from "vue-router";
import { adminApi } from "./admin/api";
import { safeNext } from "./admin/next";
import BookRuleView from "./library/BookRuleView.vue";
import BookView from "./library/BookView.vue";
import { closeGmPeek } from "./table/gmPeek";
import AddView from "./table/views/AddView.vue";
import AdventureSceneView from "./table/views/AdventureSceneView.vue";
import AdventureView from "./table/views/AdventureView.vue";
import CharacterSheetView from "./table/views/CharacterSheetView.vue";
import ChoicesView from "./table/views/ChoicesView.vue";
import ClaimView from "./table/views/ClaimView.vue";
import EditView from "./table/views/EditView.vue";
import GmView from "./table/views/GmView.vue";
import HelpView from "./table/views/HelpView.vue";
import GiveUpView from "./table/views/GiveUpView.vue";
import EnemyAddView from "./table/views/EnemyAddView.vue";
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
      { path: "/", name: "home", component: StartView, meta: { screen: "start", title: "Start" } },
      { path: "/books/:system", component: BookView, meta: { screen: "book", title: "Rulebook" } },
      { path: "/books/:system/:id", component: BookRuleView, meta: { screen: "book-rule", title: "Rule" } },
      { path: "/join", component: JoinView, meta: { screen: "join", title: "Join a table" } },
      { path: "/claim", component: ClaimView, meta: { screen: "claim", title: "Choose your character" } },
      { path: "/add", component: AddView, meta: { screen: "add", title: "Add my sheet" } },
      { path: "/campaigns/:id/add", name: "campaign-add", component: AddView, props: (to) => ({ campaign: to.params["id"] }), meta: { screen: "campaign-add", title: "Add a character" } },
      { path: "/campaigns/new", component: NewCampaignView, meta: { screen: "campaign-new", title: "Start a campaign" } },
      // For whoever holds the campaign's GM password: no admin sign-in in front.
      { path: "/campaigns/:id", name: "manage", component: () => import("./campaign/CampaignView.vue"), props: (to) => ({ id: to.params["id"], admin: false }), meta: { screen: "campaign-manage", title: "Prepare your campaign" } },
      { path: "/campaigns/:id/characters", name: "campaign-characters", component: () => import("./campaign/CharactersView.vue"), props: (to) => ({ fixed: to.params["id"] }), meta: { screen: "campaign-characters", title: "Add pre-made characters" } },
      { path: "/play", component: PlayView, meta: { screen: "play", seat: "player", title: "Sheet" } },
      { path: "/character", component: CharacterSheetView, meta: { screen: "character", seat: "player", title: "Skills and gear" } },
      { path: "/choices", component: ChoicesView, meta: { screen: "choices", seat: "player", title: "Choices" } },
      { path: "/party", component: PartyView, meta: { screen: "party", title: "Party" } },
      { path: "/rules", component: RulesView, meta: { screen: "rules", gmPeek: true, title: "Rules" } },
      { path: "/rules-add", component: RuleEditView, meta: { screen: "rule-add", gmPeek: true, title: "Add a rule" } },
      { path: "/rules/:id", component: RuleView, meta: { screen: "rule", gmPeek: true, title: "Rule" } },
      { path: "/rules/:id/edit", component: RuleEditView, meta: { screen: "rule-edit", gmPeek: true, title: "Edit a rule" } },
      { path: "/edit", component: EditView, meta: { screen: "sheet-edit", title: "Change the sheet" } },
      { path: "/share", component: ShareView, meta: { screen: "share", seat: "player", title: "What I share" } },
      { path: "/journal", component: JournalView, meta: { screen: "journal", title: "Journal" } },
      { path: "/saved", component: SavedView, meta: { screen: "saved", title: "Saved names" } },
      { path: "/gm", component: GmView, meta: { screen: "gm", seat: "gm", title: "Table" } },
      { path: "/journal/:number(\\d+)", component: PastSessionView, meta: { screen: "past-session", title: "Past session" } },
      { path: "/session", component: SessionView, meta: { screen: "session", title: "Session" } },
      { path: "/session/end", component: SessionEndView, meta: { screen: "session-end", title: "End session" } },
      { path: "/session/start", component: SessionStartView, meta: { screen: "session-start", title: "Start session" } },
      { path: "/scenes", component: ScenesView, meta: { screen: "scenes", title: "Scenes" } },
      { path: "/scenes/new", component: SceneNewView, meta: { screen: "scene-new", title: "New scene" } },
      { path: "/adventure", component: AdventureView, meta: { screen: "adventure", seat: "gm", gmPeek: true, title: "Adventure" } },
      { path: "/adventure/:index(\\d+)", component: AdventureSceneView, props: true, meta: { screen: "adventure-scene", seat: "gm", gmPeek: true, title: "Adventure scene" } },
      { path: "/enemies/add", component: EnemyAddView, meta: { screen: "enemy-add", seat: "gm", title: "Add enemies" } },
      { path: "/help", component: HelpView, meta: { screen: "help", title: "Help" } },
      { path: "/settings", component: SettingsView, meta: { screen: "settings", title: "Settings" } },
      { path: "/leave", component: LeaveView, meta: { screen: "leave", title: "Leave" } },
      { path: "/leave/free", component: GiveUpView, meta: { screen: "give-up", title: "Leave" } },
      { path: "/admin", name: "admin", component: () => import("./admin/views/AdminHomeView.vue"), meta: { screen: "admin", gate: "admin", title: "Admin" } },
      { path: "/admin/password", name: "password", component: () => import("./admin/views/PasswordView.vue"), meta: { screen: "admin-password", gate: "admin", title: "Change the password" } },
      { path: "/admin/help", name: "admin-help", component: () => import("./admin/views/AdminHelpView.vue"), meta: { screen: "admin-help", gate: "admin", title: "Admin help" } },
      { path: "/admin/invite", name: "invite", component: () => import("./admin/views/InviteView.vue"), meta: { screen: "admin-invite", gate: "admin", title: "Invite code" } },
      { path: "/admin/campaigns/:id", name: "campaign", component: () => import("./campaign/CampaignView.vue"), props: (to) => ({ id: to.params["id"], admin: true }), meta: { screen: "admin-campaign", gate: "admin", title: "Manage a campaign" } },
      { path: "/admin/campaigns/:id/add", name: "admin-campaign-add", component: AddView, props: (to) => ({ campaign: to.params["id"], admin: true }), meta: { screen: "admin-campaign-add", gate: "admin", title: "Add a character to a campaign" } },
      { path: "/admin/setup", name: "setup", component: () => import("./admin/views/SetupView.vue"), meta: { screen: "admin-setup", gate: "setup", title: "Set up this server" } },
      { path: "/admin/sign-in", name: "sign-in", component: () => import("./admin/views/SignInView.vue"), meta: { screen: "admin-sign-in", gate: "sign-in", title: "Admin sign-in" } },
      { path: "/admin/unreachable", name: "unreachable", component: () => import("./admin/views/UnreachableView.vue"), meta: { screen: "admin-unreachable", title: "Server not reachable" } },
      { path: "/admin/import", name: "import", component: () => import("./admin/views/ImportView.vue"), meta: { screen: "admin-import", gate: "admin", title: "Add a rulebook" } },
      { path: "/admin/systems", name: "systems", component: () => import("./admin/views/SystemsView.vue"), meta: { screen: "admin-systems", gate: "admin", title: "Try without a book" } },
      { path: "/admin/characters", name: "characters", component: () => import("./campaign/CharactersView.vue"), meta: { screen: "admin-characters", gate: "admin", title: "Import character sheets" } },
      { path: "/admin/imports/:id", name: "progress", component: () => import("./admin/views/ProgressView.vue"), props: true, meta: { screen: "admin-progress", gate: "admin", title: "Reading the book" } },
      { path: "/admin/imports/:id/review", name: "review", component: () => import("./admin/views/ReviewView.vue"), props: true, meta: { screen: "admin-review", gate: "admin", title: "Review the book" } },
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

  // A screen loaded on demand is gone once a newer version has replaced it: the whole page is loaded anew.
  // Once per address, so that a file that stays unreachable does not reload forever.
  const RELOADED = "hireling.reloaded";
  router.onError((error: Error, to) => {
    if (!/dynamically imported module|Importing a module script failed|Unable to preload CSS/.test(error.message)) return;
    if (sessionStorage.getItem(RELOADED) === to.fullPath) return;
    sessionStorage.setItem(RELOADED, to.fullPath);
    location.assign(to.fullPath);
  });
  router.afterEach((to, _from, failure) => {
    if (!failure && typeof sessionStorage !== "undefined" && sessionStorage.getItem(RELOADED) === to.fullPath) sessionStorage.removeItem(RELOADED);
  });

  // The warning is asked for again the next time.
  router.afterEach((to, _from, failure) => {
    // A refused navigation stays on the GM material, with what was typed there.
    if (!failure && !to.meta["gmPeek"]) closeGmPeek();
  });

  // What a design hangs its rules for one screen on.
  router.afterEach((to) => {
    const screen = to.meta["screen"];
    if (typeof document !== "undefined" && screen) document.documentElement.dataset["screen"] = String(screen);
  });

  // Until the screen is there to name itself. A screen kept across a change of address keeps its name.
  router.afterEach((to, from) => {
    // The server-side render in the tests has no document.
    if (typeof document === "undefined" || to.matched[0] === from.matched[0]) return;
    document.title = `${String(to.meta["title"])} | Hireling`;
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
