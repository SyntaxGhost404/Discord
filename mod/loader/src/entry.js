// Injected loader entry. Runs in Discord's React Native runtime right after the main
// bundle (patcher wires createAssetLoader$1.loadScript to load plugins.hbc next). By
// now every Metro module is defined, so we index them, then start plugins.
//
// A Toast is our phone-visible signal (no logcat without a PC):
//   "QoL: loaded (N modules)" -> injection + our JS ran and the registry scan worked.
import { init as metroInit, scan, findByProps } from "./runtime/metro.js";
import { init as initPlugins } from "./pluginManager.js";
import { createLogger } from "./runtime/logger.js";

// Side-effect import: registers the core "Plugins" settings entry.
import "./plugins/settingsPlugins.js";

const log = createLogger();

function toast(msg) {
  try {
    const T = findByProps("show", "SHORT", "LONG"); // ToastAndroid
    if (T) T.show("QoL: " + msg, T.SHORT);
  } catch {}
}

(function boot() {
  try {
    if (!metroInit(globalThis)) {
      log.error("metroRequire not found; loader aborted");
      return;
    }
    const n = scan();
    toast("loaded (" + n + " modules)");
    initPlugins();
  } catch (e) {
    log.error("boot failed", e);
    toast("error: " + ((e && e.message) || e));
  }
})();
