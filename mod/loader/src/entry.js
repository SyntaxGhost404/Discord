// Injected loader entry. Runs in Discord's RN runtime right after the main bundle.
//
// DIAGNOSTIC BUILD: we end with a single status report via sig() — a dependency-free
// signal (RN's global `alert`, else a native ToastAndroid proxy). It does NOT rely on
// finding any Discord module, so it fires as long as our bytecode executed at all:
//   no dialog/toast at all   -> our bundle never ran (injection path problem)
//   "ran, no metroRequire"   -> bundle ran, but the Metro require global wasn't found
//   "scanned 0 modules"      -> require found, but module ids didn't enumerate
//   "OK: N modules ..."      -> everything worked; check Settings for "Plugins"
//   "error: ..."             -> our JS threw (message included)
import { init as metroInit, scan } from "./runtime/metro.js";
import { init as initPlugins } from "./pluginManager.js";
import { createLogger } from "./runtime/logger.js";

// Side-effect import: registers the core "Plugins" settings entry.
import "./plugins/settingsPlugins.js";

const log = createLogger();

// Dependency-free, phone-visible signal. Tries RN's polyfilled global alert first
// (a visible dialog), then native ToastAndroid proxies.
function sig(msg) {
  const m = "QoL: " + msg;
  try {
    if (typeof globalThis.alert === "function") {
      globalThis.alert(m);
      return;
    }
  } catch {}
  try {
    const p = globalThis.__turboModuleProxy;
    const t = p && (p("ToastAndroid") || p("Toast"));
    if (t && t.show) {
      t.show(m, 1);
      return;
    }
  } catch {}
  try {
    const nm = globalThis.nativeModuleProxy;
    const t2 = nm && nm.ToastAndroid;
    if (t2 && t2.show) {
      t2.show(m, 1);
      return;
    }
  } catch {}
}

(function boot() {
  let status = "ran, no metroRequire";
  try {
    globalThis.__QOL = { ran: true };
    if (!metroInit(globalThis)) {
      sig(status);
      return;
    }
    const n = scan();
    globalThis.__QOL.modules = n;
    status = "scanned " + n + " modules";
    initPlugins();
    status = "OK: " + n + " modules, plugins started";
  } catch (e) {
    status = "error: " + ((e && e.message) || e);
    log.error("boot failed", e);
  }
  sig(status);
})();
