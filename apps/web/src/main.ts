// First, so that a component's own rules win over the base ones of the same weight, as in the gallery.
import "./styles";
import { createApp } from "vue";
import App from "./App.vue";
import { createAppRouter } from "./router";
import { startDevice } from "./table/device";
import { followUpdates } from "./update";

startDevice();
createApp(App).use(createAppRouter()).mount("#app");
followUpdates();
