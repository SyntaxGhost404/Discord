// Build #11: a working "Plugins" settings entry.
//
// A settings row navigates via settingData.screen = { route, getComponent }. So instead
// of fighting the row's internal onPress, we clone a real row (Advanced -> gear icon),
// override settingData.useTitle -> "Plugins" and settingData.screen -> our own screen.
// Tapping the row pushes our PluginsScreen.
import { definePlugin, getUserPlugins } from "../pluginManager.js";
import { find, findByProps } from "../runtime/metro.js";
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
  if (Array.isArray(el)) { for (const e of el) { const r = findDataEl(e, depth + 1); if (r) return r; } return null; }
  if (typeof el !== "object") return null;
  const p = el.props || {};
  if (Array.isArray(p.data) && p.data.length > 10) return el;
  if (p.children) return findDataEl(p.children, depth + 1);
  return null;
}

export default definePlugin({
  id: "core.settings-plugins",
  name: "Plugins entry",
  core: true,
  start() {
    const React = find((m) => m && m.createElement && m.Component);
    const RN = find((m) => m && m.View && m.Text && m.ScrollView) || findByProps("View", "Text", "ScrollView");
    const ov = find((m) => { try { return m && m.default && m.default.name === "SettingsOverviewScreen"; } catch { return false; } });
    globalThis.__QOL.ov = !!ov;
    if (!ov || !React || !RN) return;

    // our settings screen (stable reference)
    function PluginsScreen() {
      const plugins = getUserPlugins();
      const kids = [
        React.createElement(RN.Text, { key: "_t", style: { color: "#f2f3f5", fontSize: 20, fontWeight: "700", paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8 } }, "Plugins"),
      ];
      if (plugins.length) {
        for (const p of plugins) {
          kids.push(React.createElement(RN.View, { key: p.id, style: { paddingHorizontal: 16, paddingVertical: 12 } },
            React.createElement(RN.Text, { style: { color: "#f2f3f5", fontSize: 16 } }, p.name || p.id),
            p.description ? React.createElement(RN.Text, { style: { color: "#949ba4", fontSize: 13, marginTop: 2 } }, p.description) : null));
        }
      } else {
        kids.push(React.createElement(RN.Text, { key: "_e", style: { color: "#949ba4", fontSize: 15, paddingHorizontal: 16 } }, "No plugins installed yet.\nYour QoL features will show up here."));
      }
      return React.createElement(RN.ScrollView, { style: { flex: 1 } }, kids);
    }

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
              if (data.some((d) => d && d.__qol)) return tree;
              const rows = data.filter((d) => d && d.type === "section_row" && d.settingData);
              if (!rows.length) return tree;
              const template = rows.find((d) => /ADVANCED/i.test(d.setting || "")) || rows[rows.length - 1];
              const origScreen = template.settingData.screen || {};

              const ourItem = {
                ...template,
                setting: "__QOL_PLUGINS__",
                settingData: {
                  ...template.settingData,
                  useTitle: () => "Plugins",
                  screen: { ...origScreen, route: "QoLPlugins", getComponent: () => PluginsScreen },
                },
                start: true,
                end: true,
                __qol: true,
              };

              let at = data.length;
              for (let i = data.length - 1; i >= 0; i--) if (data[i] && data[i].type === "section_header") { at = i; break; }
              const newData = data.slice(0, at).concat([ourItem], data.slice(at));
              return React.cloneElement(tree, { data: newData });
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
