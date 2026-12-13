import { createApp } from "vue";
import "../styles";
import CatalogueView from "./CatalogueView.vue";
import ScreenView from "./ScreenView.vue";

const query = new URLSearchParams(location.search);
const theme = query.get("theme");
if (theme === "dark" || theme === "light") document.documentElement.dataset.theme = theme;

createApp(query.get("view") === "screen" ? ScreenView : CatalogueView).mount("#app");
