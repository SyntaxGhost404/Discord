// Build #5: confirm we can intercept the settings overview render, and dump its
// React element tree so we know exactly where to inject the "Plugins" row.
//
// Why render-patching: Discord's settings rows are built inside SettingsOverviewScreen
// and the per-setting "def" field names are minified (build-specific), so we can't
// register a native def by name. Cloning/inserting into the rendered tree is the robust
// route. First we just need to prove the hook fires and learn the tree shape.
import { definePlugin } from "../pluginManager.js";
import { find } from "../runtime/metro.js";
import { after } from "../runtime/patcher.js";

function typeName(t) {
  if (!t) return "null";
  if (typeof t === "string") return t;
  return t.displayName || t.name || "Anon";
}

function walk(el, depth, out) {
  if (out.length > 44 || depth > 9) return;
  if (Array.isArray(el)) {
    for (const e of el) walk(e, depth, out);
    return;
  }
  if (!el || typeof el !== "object") return;
  const p = el.props || {};
  const label = p.label || p.title || p.text || p.header || p.children && typeof p.children === "string" && p.children || "";
  out.push("  ".repeat(Math.min(depth, 9)) + typeName(el.type) + (label ? " '" + String(label).slice(0, 22) + "'" : ""));
  if (p.children && typeof p.children !== "string") walk(p.children, depth + 1, out);
}

export default definePlugin({
  id: "core.settings-plugins",
  name: "Plugins entry",
  core: true,
  start() {
    const ov = find((m) => {
      try {
        return m && m.default && m.default.name === "SettingsOverviewScreen";
      } catch {
        return false;
      }
    });
    globalThis.__QOL.ov = !!ov;
    if (!ov) return;

    let reported = false;
    after(ov, "default", (args, ret) => {
      if (!reported) {
        reported = true;
        try {
          const out = [];
          walk(ret, 0, out);
          const setTimeout = globalThis.setTimeout || ((f) => f());
          setTimeout(() => {
            try {
              globalThis.alert("QoL tree:\n" + out.join("\n"));
            } catch {}
          }, 400);
        } catch (e) {
          try { globalThis.alert("QoL walk err: " + ((e && e.message) || e)); } catch {}
        }
      }
      return ret;
    });
    globalThis.__QOL.patched = true;
  },
});
