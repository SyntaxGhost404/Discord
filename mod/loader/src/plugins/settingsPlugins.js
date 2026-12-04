// Build #7: the settings list is virtualized — the inner component renders
// <List data={[...61 items]} renderItem={...}/>. Rows are data items, not elements.
// Inspect the item schema (fields are minified) so build #8 can craft/clone a
// "Plugins" item and splice it into data.
import { definePlugin } from "../pluginManager.js";
import { find } from "../runtime/metro.js";
import { after } from "../runtime/patcher.js";

function resolveRenderFn(t) {
  if (typeof t === "function" && !(t.prototype && t.prototype.isReactComponent)) return t;
  if (t && typeof t === "object") {
    if (typeof t.type === "function") return t.type;
    if (typeof t.render === "function") return t.render;
  }
  return null;
}

// find the first descendant element that carries an array `data` prop
function findDataEl(el, depth) {
  if (!el || depth > 12) return null;
  if (Array.isArray(el)) {
    for (const e of el) { const r = findDataEl(e, depth + 1); if (r) return r; }
    return null;
  }
  if (typeof el !== "object") return null;
  const p = el.props || {};
  if (Array.isArray(p.data) && p.data.length > 10) return el;
  if (p.children) return findDataEl(p.children, depth + 1);
  return null;
}

function describeItem(it) {
  if (!it || typeof it !== "object") return String(typeof it);
  const parts = [];
  let keys;
  try { keys = Object.keys(it); } catch { return "?"; }
  for (const k of keys.slice(0, 9)) {
    let v;
    try { v = it[k]; } catch { continue; }
    const t = typeof v;
    if (t === "string") parts.push(k + "='" + v.slice(0, 14) + "'");
    else if (t === "function") parts.push(k + "=fn");
    else if (t === "number" || t === "boolean") parts.push(k + "=" + v);
    else if (v && t === "object") parts.push(k + "={" + Object.keys(v).slice(0, 4).join(",") + "}");
    else parts.push(k + "=" + t);
  }
  return parts.join(" ");
}

let alerted = false;
function onceAlert(msg) {
  if (alerted) return;
  alerted = true;
  const st = globalThis.setTimeout || ((f) => f());
  st(() => { try { globalThis.alert("QoL: " + msg); } catch {} }, 400);
}

export default definePlugin({
  id: "core.settings-plugins",
  name: "Plugins entry",
  core: true,
  start() {
    const React = find((m) => m && m.createElement && m.Component);
    const ov = find((m) => { try { return m && m.default && m.default.name === "SettingsOverviewScreen"; } catch { return false; } });
    globalThis.__QOL.ov = !!ov;
    if (!ov || !React) return;

    let Wrapped = null;
    let cachedRf = null;
    after(ov, "default", (args, ret) => {
      try {
        const rf = resolveRenderFn(ret.type);
        if (typeof rf !== "function") { onceAlert("ov type not fn"); return ret; }
        if (rf !== cachedRf) {
          cachedRf = rf;
          Wrapped = function (p) {
            const tree = rf(p);
            try {
              const el = findDataEl(tree, 0);
              const data = el && el.props && el.props.data;
              if (!Array.isArray(data)) { onceAlert("no data array found"); return tree; }
              // first item that has a function field (likely an interactive row)
              let rowIdx = data.findIndex((it) => it && typeof it === "object" && Object.values(it).some((v) => typeof v === "function"));
              const lines = [];
              for (const i of [0, 1, 2, 3]) if (data[i]) lines.push("[" + i + "] " + describeItem(data[i]));
              if (rowIdx >= 0) lines.push("rowItem[" + rowIdx + "] " + describeItem(data[rowIdx]));
              onceAlert("data[" + data.length + "] renderItem=" + (typeof (el.props.renderItem) === "function") + "\n" + lines.join("\n"));
            } catch (e) { onceAlert("inspectErr " + ((e && e.message) || e)); }
            return tree;
          };
          Wrapped.displayName = "QoLOverview";
        }
        return React.createElement(Wrapped, ret.props);
      } catch (e) { onceAlert("hookErr " + ((e && e.message) || e)); return ret; }
    });
    globalThis.__QOL.patched = true;
  },
});
