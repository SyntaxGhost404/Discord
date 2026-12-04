// Injected loader entry — DISCOVERY BUILD.
// The loader works (module scan OK), but we don't yet know the runtime shape of
// Discord's settings system. This build inspects the live modules and reports the
// structure via a dialog so we can write the correct "Plugins" row hook.
import { init as metroInit, scan, find, getModules } from "./runtime/metro.js";
import { createLogger } from "./runtime/logger.js";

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

function kind(x) {
  try {
    if (Array.isArray(x)) return "arr[" + x.length + "]";
    if (x && typeof x === "object") return "obj{" + Object.keys(x).slice(0, 8).join(",") + "}";
    if (typeof x === "function") return "fn:" + (x.name || "?");
    return typeof x;
  } catch { return "?"; }
}

function discover() {
  const L = [];
  // 1) modules whose exports have a settings-sections-ish key
  const hits = [];
  for (const { id, exp } of getModules()) {
    if (!exp || typeof exp !== "object") continue;
    let keys;
    try { keys = Object.keys(exp); } catch { continue; }
    for (const k of keys) {
      if (/UserSettingsSections|SettingsSections|SettingsOverview|SettingSections|getSettingsSections/i.test(k)) {
        let v;
        try { v = exp[k]; } catch {}
        hits.push(id + "." + k + "=" + kind(v));
      }
    }
    // default export named like the screen/sections
    try {
      const d = exp.default;
      if (d && typeof d === "function" && /SettingsOverview|UserSettingsSections/i.test(d.name || "")) {
        hits.push(id + " default fn " + d.name);
      }
    } catch {}
  }
  L.push("secHits=" + hits.length);
  L.push(...hits.slice(0, 6));

  // 2) shape of a single setting def (screenName + renderScreen)
  const def = find((m) => m && m.renderScreen && (m.screenName || m.usePredicate));
  L.push("def=" + (def ? Object.keys(def).slice(0, 12).join(",") : "none"));

  // 3) the overview screen module keys
  const ov = find((m) => {
    try { return m && m.default && m.default.name === "SettingsOverviewScreen"; } catch { return false; }
  });
  L.push("overview=" + (ov ? Object.keys(ov).slice(0, 8).join(",") : "none"));

  return L.join("\n");
}

(function boot() {
  try {
    globalThis.__QOL = { ran: true };
    if (!metroInit(globalThis)) { sig("no metroRequire"); return; }
    const n = scan();
    sig("n=" + n + "\n" + discover());
  } catch (e) {
    log.error("boot failed", e);
    sig("err " + ((e && e.message) || e));
  }
})();
