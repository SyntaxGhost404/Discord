// Build #9: inject a working "Plugins" row into the virtualized settings list.
//
// Each list item is { type:'section_header'|'section_row', setting, settingData, start, end }.
// We clone a real section_row (preferring Advanced, for a neutral gear icon), override
// settingData.useTitle -> "Plugins", insert it before the last section, and wrap renderItem
// so our row's tap runs our code. The row's real tap handler is nested, so we recursively
// replace every onPress in the rendered row.
import { definePlugin, getUserPlugins } from "../pluginManager.js";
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

// recursively replace every onPress in a rendered element tree
function overridePress(el, handler, React) {
  if (Array.isArray(el)) return el.map((e) => overridePress(e, handler, React));
  if (!el || typeof el !== "object" || !el.props) return el;
  const p = el.props;
  const hasChildren = "children" in p;
  const newChildren = hasChildren ? overridePress(p.children, handler, React) : undefined;
  const hasPress = typeof p.onPress === "function";
  if (!hasPress && newChildren === p.children) return el;
  const over = hasPress ? { onPress: handler } : {};
  return hasChildren ? React.cloneElement(el, over, newChildren) : React.cloneElement(el, over);
}

function openPlugins() {
  try {
    const list = getUserPlugins();
    const body = list.length
      ? list.map((p) => "• " + (p.name || p.id)).join("\n")
      : "No plugins installed yet.\nYour QoL features will show up here.";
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

    let Wrapped = null;
    let cachedRf = null;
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
              if (data.some((d) => d && d.__qol)) return tree;
              const rows = data.filter((d) => d && d.type === "section_row" && d.settingData);
              if (!rows.length) return tree;
              const template = rows.find((d) => /ADVANCED/i.test(d.setting || "")) || rows[rows.length - 1];

              const ourItem = {
                ...template,
                setting: "__QOL_PLUGINS__",
                settingData: { ...template.settingData, useTitle: () => "Plugins" },
                start: true,
                end: true,
                __qol: true,
              };

              let at = data.length;
              for (let i = data.length - 1; i >= 0; i--) {
                if (data[i] && data[i].type === "section_header") { at = i; break; }
              }
              const newData = data.slice(0, at).concat([ourItem], data.slice(at));

              const origRender = el.props.renderItem;
              const newRender = (info) => {
                const out = origRender(info);
                if (info && info.item && info.item.__qol) {
                  try { return overridePress(out, openPlugins, React); } catch { return out; }
                }
                return out;
              };

              return React.cloneElement(tree, { data: newData, renderItem: newRender });
            } catch {
              return tree;
            }
          };
          Wrapped.displayName = "QoLOverview";
        }
        return React.createElement(Wrapped, ret.props);
      } catch (e) {
        return ret;
      }
    });
    globalThis.__QOL.patched = true;
  },
});
