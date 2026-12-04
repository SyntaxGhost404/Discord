// Build #13: native-looking "Plugins" entry + full-screen control panel.
//
// The row (gear icon, in Settings) captures its own tap and opens a full-screen Modal we
// render and style ourselves (Discord dark palette, header + back, cards, real switches).
// This sidesteps Discord's route registry while still looking native.
import { definePlugin, getUserPlugins, isEnabled, setEnabled } from "../pluginManager.js";
import { find, findByProps } from "../runtime/metro.js";
import { after } from "../runtime/patcher.js";

const C = {
  bg: "#111214",
  card: "#2b2d31",
  text: "#f2f3f5",
  muted: "#949ba4",
  accent: "#5865f2",
  off: "#80848e",
  divider: "#1e1f22",
};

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
    const RN = find((m) => m && m.View && m.Text && m.ScrollView && m.Modal) || findByProps("View", "Text", "ScrollView", "Modal");
    const ov = find((m) => { try { return m && m.default && m.default.name === "SettingsOverviewScreen"; } catch { return false; } });
    globalThis.__QOL.ov = !!ov;
    if (!ov || !React || !RN) return;
    const h = React.createElement;
    const Touchable = RN.Pressable || RN.TouchableOpacity;

    function PluginRow(p, bump) {
      const enabled = isEnabled(p.id);
      return h(RN.View, { key: p.id, style: { backgroundColor: C.card, borderRadius: 12, padding: 16, marginBottom: 8 } },
        h(RN.View, { style: { flexDirection: "row", alignItems: "center" } },
          h(RN.View, { style: { flex: 1, paddingRight: 12 } },
            h(RN.Text, { style: { color: C.text, fontSize: 16, fontWeight: "600" } }, p.name || p.id),
            p.description ? h(RN.Text, { style: { color: C.muted, fontSize: 13, marginTop: 2 } }, p.description) : null),
          h(RN.Switch, {
            value: enabled,
            onValueChange: async (v) => { await setEnabled(p.id, v); bump(); },
            trackColor: { true: C.accent, false: C.off },
            thumbColor: "#ffffff",
          })),
        (enabled && typeof p.render === "function") ? h(RN.View, { style: { marginTop: 12 } }, p.render()) : null);
    }

    function PluginsHost() {
      const [visible, setVisible] = React.useState(false);
      const [, force] = React.useState(0);
      const bump = () => force((n) => n + 1);
      React.useEffect(() => {
        globalThis.__QOL.openPanel = () => setVisible(true);
        return () => { if (globalThis.__QOL) globalThis.__QOL.openPanel = null; };
      }, []);
      const plugins = getUserPlugins();
      return h(RN.Modal, { visible, animationType: "slide", transparent: false, onRequestClose: () => setVisible(false) },
        h(RN.View, { style: { flex: 1, backgroundColor: C.bg } },
          h(RN.View, { style: { flexDirection: "row", alignItems: "center", paddingTop: 44, paddingBottom: 12, paddingHorizontal: 8, borderBottomWidth: 1, borderBottomColor: C.divider } },
            h(Touchable, { onPress: () => setVisible(false), style: { padding: 10 } }, h(RN.Text, { style: { color: C.text, fontSize: 26, lineHeight: 26 } }, "‹")),
            h(RN.Text, { style: { color: C.text, fontSize: 20, fontWeight: "700", marginLeft: 4 } }, "Plugins")),
          h(RN.ScrollView, { style: { flex: 1 }, contentContainerStyle: { padding: 16 } },
            plugins.length
              ? plugins.map((p) => PluginRow(p, bump))
              : h(RN.View, { style: { backgroundColor: C.card, borderRadius: 12, padding: 16 } },
                  h(RN.Text, { style: { color: C.text, fontSize: 16, fontWeight: "600" } }, "No plugins yet"),
                  h(RN.Text, { style: { color: C.muted, fontSize: 14, marginTop: 6, lineHeight: 20 } },
                    "This is your mod's control panel. As we add QoL features, each one shows up here with its own on/off switch.")))));
    }

    let Wrapped = null, cachedRf = null;
    after(ov, "default", (args, p0) => {
      try {
        const rf = resolveRenderFn(p0.type);
        if (typeof rf !== "function") return p0;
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
                const ourItem = { ...template, setting: "__QOL_PLUGINS__", settingData: { ...template.settingData, useTitle: () => "Plugins" }, start: true, end: true, __qol: true };
                let at = data.length;
                for (let i = data.length - 1; i >= 0; i--) if (data[i] && data[i].type === "section_header") { at = i; break; }
                newData = data.slice(0, at).concat([ourItem], data.slice(at));
              }
              const newRender = (info) => {
                if (info && info.item && info.item.__qol) {
                  const native = origRender(info);
                  return h(Touchable, { onPress: () => { try { globalThis.__QOL.openPanel && globalThis.__QOL.openPanel(); } catch {} }, android_ripple: { color: "#ffffff22" } },
                    h(RN.View, { pointerEvents: "none" }, native));
                }
                return origRender(info);
              };
              return h(React.Fragment, null, React.cloneElement(tree, { data: newData, renderItem: newRender }), h(PluginsHost));
            } catch { return tree; }
          };
          Wrapped.displayName = "QoLOverview";
        }
        return h(Wrapped, p0.props);
      } catch (e) { return p0; }
    });
    globalThis.__QOL.patched = true;
  },
});
