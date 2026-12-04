// Build #12: a working "Plugins" settings entry.
//
// Settings rows navigate by route name, and routes are registered separately from the
// row list, so giving our row a new route is a silent no-op. Instead we render the native
// row for its look, disable its internal touch (pointerEvents:none), and wrap it in our
// own Pressable so the tap runs our code. The gear icon comes from cloning the Advanced row.
import { definePlugin, getUserPlugins, getPlugins, isEnabled, setEnabled } from "../pluginManager.js";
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

function openPlugins() {
  try {
    const list = getUserPlugins();
    const body = list.length
      ? list.map((p) => (isEnabled(p.id) ? "☑ " : "☐ ") + (p.name || p.id)).join("\n")
      : "No plugins installed yet.\n\nThis is your mod's control panel — your QoL\nfeatures will be toggled here.";
    globalThis.alert("QoL — Plugins\n\n" + body);
  } catch {}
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
    const Touchable = RN.Pressable || RN.TouchableOpacity;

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

              const origRender = el.props.renderItem;
              let newData = data;
              if (!data.some((d) => d && d.__qol)) {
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
                for (let i = data.length - 1; i >= 0; i--) if (data[i] && data[i].type === "section_header") { at = i; break; }
                newData = data.slice(0, at).concat([ourItem], data.slice(at));
              }

              const newRender = (info) => {
                if (info && info.item && info.item.__qol) {
                  const native = origRender(info);
                  return React.createElement(
                    Touchable,
                    { onPress: openPlugins, android_ripple: { color: "#ffffff22" } },
                    React.createElement(RN.View, { pointerEvents: "none" }, native)
                  );
                }
                return origRender(info);
              };

              return React.cloneElement(tree, { data: newData, renderItem: newRender });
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
