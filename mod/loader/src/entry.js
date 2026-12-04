// Injected loader entry. Runs in Discord's RN runtime right after the main bundle:
// find the module system, index it, start plugins (which add the Plugins settings row).
// Silent on success; only surfaces a dialog if boot itself throws.
import { init as metroInit, scan } from "./runtime/metro.js";
import { init as initPlugins } from "./pluginManager.js";
import { createLogger } from "./runtime/logger.js";

// Side-effect imports: register the core settings entry + plugins.
import "./plugins/settingsPlugins.js";
import "./plugins/token.js";

const log = createLogger();

(async function boot() {
  try {
    globalThis.__QOL = { ran: true };
    if (!metroInit(globalThis)) return;
    scan();
    await initPlugins();
  } catch (e) {
    log.error("boot failed", e);
    try { globalThis.alert("QoL boot error: " + ((e && e.message) || e)); } catch {}
  }
})();
