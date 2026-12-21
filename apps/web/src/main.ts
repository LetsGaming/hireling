// First, so that a component's own rules win over the base ones of the same weight, as in the gallery.
import "./styles";
import { createApp } from "vue";
import App from "./App.vue";
import { createAppRouter } from "./router";
import { keepFocus } from "./keep-focus";
import { keepSignedIn } from "./table/campaigns";
import { startDevice } from "./table/device";
import { restoreUnsent } from "./table/durable";
import { adopt } from "./table/kept";
import { followUpdates } from "./update";

startDevice();
// Every face at once: one first asked for when the data arrives swaps in later and re-wraps what is shown.
const FACES = [
  ...["400", "700"].map((weight) => `${weight} 1em 'Source Serif 4'`),
  ...["400", "500", "700"].map((weight) => `${weight} 1em 'Source Sans 3'`),
];
for (const face of FACES) void document.fonts?.load(face);
void restoreUnsent().finally(() => {
  adopt();
  createApp(App).use(createAppRouter()).mount("#app");
  keepFocus();
  followUpdates();
  keepSignedIn();
});
