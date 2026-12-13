import { createApp } from "vue";
import App from "./App.vue";
import { createAppRouter } from "./router";
import "./styles";
import { startDevice } from "./table/device";

startDevice();
createApp(App).use(createAppRouter()).mount("#app");
