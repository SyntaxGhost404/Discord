// Injected loader entry. This bundle is evaluated in Discord Android's React Native
// runtime, before the main bundle, so Metro module capture catches every module.
// Plugin work is deferred until the app is set up (afterMainBundle).
import { installCapture, afterMainBundle } from "./runtime/metro.js";
import { init as initPlugins } from "./pluginManager.js";
import { createLogger } from "./runtime/logger.js";

// Side-effect imports: each registers a plugin via definePlugin().
import "./plugins/settingsPlugins.js"; // core: the "Plugins" settings entry
// (add future QoL plugins here)

const log = createLogger();

(function boot() {
  try {
    if (!installCapture(globalThis)) {
      log.error("module capture failed; mod boot aborted");
      return;
    }
    afterMainBundle(() => initPlugins());
    log.log("boot scheduled");
  } catch (e) {
    log.error("boot threw", e);
  }
})();
