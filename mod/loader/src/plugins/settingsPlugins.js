// Build #10: the row's navigation is internal to Discord's row component and driven by
// settingData, so overriding onPress in renderItem's output doesn't catch it. Inspect the
// FULL settingData and the props the row component receives, to find the real tap target.
// Still injects the gear "Plugins" row so nothing regresses while we inspect.
import { definePlugin, getUserPlugins } from "../pluginManager.js";
import { find } from "../runtime/metro.js";
import { after } from "../runtime/patcher.js";

function typeName(t) {
  if (!t) return "null";
  if (typeof t === "string") return t;
  return t.displayName || t.name || (typeof t === "object" ? "Obj" : "Anon");
}

function resolveRenderFn(t) {
  if (typeof t === "function" && !(t.prototype && t.prototype.isReactComponent)) return t;
  if (t && typeof t === "object") {
    if (typeof t.type === "function") return t.type;
    if (typeof t.render === "function") return t.render;
  }
  return null;
}

function findDataEl(el, depth) {
  if (!el || depth > 12) return null;
  if (Array.isArray(el)) { for (const e of el) { const r = findDataEl(e, depth + 1); if (r) return r; } return null; }
  if (typeof el !== "object") return null;
  const p = el.props || {};
  if (Array.isArray(p.data) && p.data.length > 10) return el;
  if (p.children) return findDataEl(p.children, depth + 1);
  return null;
}

function keyvals(o) {
  if (!o || typeof o !== "object") return String(typeof o);
  const parts = [];
  let keys;
  try { keys = Object.keys(o); } catch { return "?"; }
  for (const k of keys) {
    let v; try { v = o[k]; } catch { continue; }
    const t = typeof v;
    parts.push(k + "=" + (t === "string" ? "'" + v.slice(0, 14) + "'" : t === "function" ? "fn" : (t === "object" && v) ? "{" + Object.keys(v).slice(0, 6).join(",") + "}" : String(v)));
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

function openPlugins() {
  try {
    const list = getUserPlugins();
    const body = list.length ? list.map((p) => "• " + (p.name || p.id)).join("\n") : "No plugins yet.";
    globalThis.alert("QoL Plugins\n\n" + body);
  } catch {}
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

    let Wrapped = null, cachedRf = null;
    after(ov, "default", (args, ret) => {
      try {
        const rf = resolveRenderFn(ret.type);
        if (typeof rf !== "function") return ret;
        if (rf !== cachedRf) {
          cachedRf = rf;
          Wrapped = function (p) {
            const tree = rf(p);
            try {
              const el = findDataEl(tree, 0);
              if (!el || !Array.isArray(el.props.data)) return tree;
              const data = el.props.data;
              const rows = data.filter((d) => d && d.type === "section_row" && d.settingData);
              if (!rows.length) return tree;
              const template = rows.find((d) => /ADVANCED/i.test(d.setting || "")) || rows[rows.length - 1];

              // ---- inspect: full item + settingData + the row element props ----
              const origRender = el.props.renderItem;
              let rowInfo = "n/a";
              try {
                const rowEl = origRender({ item: template, index: 1 });
                rowInfo = typeName(rowEl && rowEl.type) + " props=" + Object.keys((rowEl && rowEl.props) || {}).join(",");
              } catch (e) { rowInfo = "renderErr " + ((e && e.message) || e); }
              onceAlert("item: " + keyvals(template) + "\nsd: " + keyvals(template.settingData) + "\nrowEl: " + rowInfo);

              // ---- still inject the gear Plugins row ----
              if (!data.some((d) => d && d.__qol)) {
                const ourItem = { ...template, setting: "__QOL_PLUGINS__", settingData: { ...template.settingData, useTitle: () => "Plugins" }, start: true, end: true, __qol: true };
                let at = data.length;
                for (let i = data.length - 1; i >= 0; i--) if (data[i] && data[i].type === "section_header") { at = i; break; }
                const newData = data.slice(0, at).concat([ourItem], data.slice(at));
                const newRender = (info) => {
                  if (info && info.item && info.item.__qol) {
                    const out = origRender(info);
                    try { return React.cloneElement(out, { onPress: openPlugins }); } catch { return out; }
                  }
                  return origRender(info);
                };
                return React.cloneElement(tree, { data: newData, renderItem: newRender });
              }
              return tree;
            } catch { return tree; }
          };
          Wrapped.displayName = "QoLOverview";
        }
        return React.createElement(Wrapped, ret.props);
      } catch (e) { return ret; }
    });
    globalThis.__QOL.patched = true;
  },
});
