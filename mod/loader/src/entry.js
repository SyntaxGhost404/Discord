// Injected loader entry — build #5.
// Starts plugins (which installs the settings-overview render hook), then reports
// readiness. When you open Settings, the hook fires and dumps the render tree.
import { init as metroInit, scan } from "./runtime/metro.js";
import { init as initPlugins } from "./pluginManager.js";
import { createLogger } from "./runtime/logger.js";

// Side-effect import: registers the core "Plugins" settings hook.
import "./plugins/settingsPlugins.js";

const log = createLogger();

function sig(msg) {
  const m = "QoL: " + msg;
  try { if (typeof globalThis.alert === "function") { globalThis.alert(m); return; } } catch {}
  try {
    const p = globalThis.__turboModuleProxy;
    const t = p && (p("ToastAndroid") || p("Toast"));
    if (t && t.show) { t.show(m, 1); return; }
  } catch {}
}

(async function boot() {
  try {
    globalThis.__QOL = { ran: true };
    if (!metroInit(globalThis)) { sig("no metroRequire"); return; }
    const n = scan();
    await initPlugins();
    sig("ready n=" + n + " ov=" + globalThis.__QOL.ov + " patched=" + globalThis.__QOL.patched);
  } catch (e) {
    log.error("boot failed", e);
    sig("err " + ((e && e.message) || e));
  }
})();
