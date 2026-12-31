import { App } from "stackui";
import routes from "virtual:stackui/routes";
import { settings } from "./settings.ts";

App(routes)
  .tint(() => settings.tint)
  .preferredColorScheme(() => settings.colorScheme)
  .mount("#app");
