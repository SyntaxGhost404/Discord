// Build #6: SettingsOverviewScreen returns <Anon/>, a wrapper that renders the real
// rows one level deeper. We wrap that inner component, walk its output to find the
// row list, and inject a cloned "Plugins" row. If no rows are found we dump the inner
// tree so we can see how the list is built (e.g. a virtualized list with a data prop).
import { definePlugin } from "../pluginManager.js";
import { find } from "../runtime/metro.js";
import { after } from "../runtime/patcher.js";

function typeName(t) {
  if (!t) return "null";
  if (typeof t === "string") return t;
  return t.displayName || t.name || (typeof t === "object" ? "Obj" : "Anon");
}

// a function we can call to get a component's rendered output (plain fn / memo / forwardRef)
function resolveRenderFn(t) {
  if (typeof t === "function" && !(t.prototype && t.prototype.isReactComponent)) return t;
  if (t && typeof t === "object") {
    if (typeof t.type === "function") return t.type;
    if (typeof t.render === "function") return t.render;
  }
  return null;
}

function dump(el, depth, out) {
  if (out.length > 40 || depth > 10) return;
  if (Array.isArray(el)) { for (const e of el) dump(e, depth, out); return; }
  if (!el || typeof el !== "object") return;
  const p = el.props || {};
  const lbl =
    (typeof p.label === "string" && p.label) ||
    (typeof p.title === "string" && p.title) ||
    (typeof p.children === "string" && p.children) || "";
  const extra = Array.isArray(p.data) ? " data[" + p.data.length + "]" : Array.isArray(p.sections) ? " sections[" + p.sections.length + "]" : "";
  out.push("  ".repeat(Math.min(depth, 10)) + typeName(el.type) + (lbl ? " '" + lbl.slice(0, 18) + "'" : "") + extra);
  if (p.children && typeof p.children !== "string") dump(p.children, depth + 1, out);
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
    globalThis.__QOL.React = !!React;
    if (!ov || !React) return;

    const isRow = (el) => el && el.props && typeof el.props.label !== "undefined" && typeof el.props.onPress === "function";

    function injectRow(tree) {
      let done = false;
      function rec(node) {
        if (done) return;
        if (Array.isArray(node)) {
          const sample = node.find(isRow);
          if (sample) {
            const clone = React.cloneElement(sample, {
              label: "Plugins",
              onPress: () => { try { globalThis.alert("QoL: Plugins ✅ (row works)"); } catch {} },
              key: "qol-plugins",
            });
            node.push(clone);
            done = true;
            return;
          }
          for (const n of node) { rec(n); if (done) return; }
          return;
        }
        if (node && node.props) rec(node.props.children);
      }
      rec(tree);
      return done;
    }

    let Wrapped = null;
    let cachedRf = null;
    after(ov, "default", (args, ret) => {
      try {
        const rf = resolveRenderFn(ret.type);
        if (typeof rf !== "function") {
          onceAlert("ov type " + typeName(ret.type) + "/" + typeof ret.type);
          return ret;
        }
        if (rf !== cachedRf) {
          cachedRf = rf;
          Wrapped = function (p) {
            const tree = rf(p);
            try {
              const ok = injectRow(tree);
              if (!ok) { const o = []; dump(tree, 0, o); onceAlert("no rows:\n" + o.join("\n")); }
              else onceAlert("injected ✅");
            } catch (e) { onceAlert("injErr " + ((e && e.message) || e)); }
            return tree;
          };
          Wrapped.displayName = "QoLOverview";
        }
        return React.createElement(Wrapped, ret.props);
      } catch (e) {
        onceAlert("hookErr " + ((e && e.message) || e));
        return ret;
      }
    });
    globalThis.__QOL.patched = true;
  },
});
