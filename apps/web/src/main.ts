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
void restoreUnsent().finally(() => {
  adopt();
  createApp(App).use(createAppRouter()).mount("#app");
  keepFocus();
  followUpdates();
  keepSignedIn();
});
