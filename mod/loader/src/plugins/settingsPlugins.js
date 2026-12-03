// The "Plugins" entry in Discord's Settings tab + the screen it opens.
//
// Discord assembles its settings screen from per-setting "def" modules under
// modules/user_settings/defs/native/*Setting.tsx. Each def looks roughly like:
//     { screenName, useTrailing?, usePredicate?, renderScreen }
// (confirmed against PhoenixSetting / ReactCompilerSetting). We add one def for a
// native-looking "Plugins" row whose screen lists installed plugins with switches.
//
// VERIFY ON-DEVICE (two integration points, marked [V1]/[V2] below):
//   [V1] which module exposes the settings list/registry, and how a def is added
//   [V2] the design-system components for a settings row/section (we fall back to
//        plain react-native View/Text/Switch if Discord's components aren't found)
import { definePlugin, getUserPlugins, isEnabled, setEnabled } from "../pluginManager.js";
import { find, findByProps } from "../runtime/metro.js";
import { after } from "../runtime/patcher.js";
import { createLogger } from "../runtime/logger.js";

const log = createLogger("settings");
const SCREEN = "Plugins";

function getReact() {
  return find((m) => m && typeof m.createElement === "function" && m.Component);
}
function getRN() {
  return findByProps("View", "Text", "ScrollView");
}

// The screen body: a scrollable list of plugin rows, each with a Switch.
function makeRenderScreen(React, RN) {
  return function PluginsScreen() {
    const [, force] = React.useState(0);
    const rows = getUserPlugins().map((p) =>
      React.createElement(
        RN.View,
        { key: p.id, style: { flexDirection: "row", alignItems: "center", padding: 16 } },
        React.createElement(
          RN.View,
          { style: { flex: 1 } },
          React.createElement(RN.Text, { style: { fontSize: 16, fontWeight: "600" } }, p.name || p.id),
          p.description
            ? React.createElement(RN.Text, { style: { opacity: 0.7, marginTop: 2 } }, p.description)
            : null
        ),
        React.createElement(RN.Switch, {
          value: isEnabled(p.id),
          onValueChange: async (v) => {
            await setEnabled(p.id, v);
            force((n) => n + 1);
          },
        })
      )
    );
    if (rows.length === 0) {
      rows.push(
        React.createElement(
          RN.Text,
          { key: "__empty", style: { padding: 16, opacity: 0.7 } },
          "No plugins installed yet."
        )
      );
    }
    return React.createElement(RN.ScrollView, { style: { flex: 1 } }, rows);
  };
}

// Build the Discord-style setting def for the Plugins row.
function buildDef(React, RN) {
  return {
    screenName: SCREEN,
    title: "Plugins",
    // usePredicate controls whether the row shows; always true for us.
    usePredicate: () => true,
    // useTrailing can render the ">" chevron / a count; keep default by omitting.
    renderScreen: makeRenderScreen(React, RN),
  };
}

export default definePlugin({
  id: "core.settings-plugins",
  name: "Plugins settings entry",
  core: true,
  start() {
    const React = getReact();
    const RN = getRN();
    if (!React || !RN || !RN.Switch) {
      log.error("[V2] React / react-native (incl. Switch) not found; cannot build screen");
      return;
    }

    const def = buildDef(React, RN);

    // [V1] Find the settings registry and add our def. The exact shape is unknown
    // offline, so we try a few shapes and patch the list accessor. Confirm against a
    // live bundle and keep only the branch that matches.
    const registry =
      find((m) => m && (m.UserSettingsSections || m.getUserSettingsSections)) ||
      findByProps("useSettingDefinitions") ||
      findByProps("getSettingDefinitions");

    if (!registry) {
      log.error("[V1] settings registry not found; Plugins row not added (verify filter on-device)");
      return;
    }

    // Shape A: a function that returns the list of defs -> append ours after it runs.
    for (const key of ["getUserSettingsSections", "getSettingDefinitions", "useSettingDefinitions"]) {
      if (typeof registry[key] === "function") {
        after(registry, key, (_args, ret) => {
          try {
            if (Array.isArray(ret)) return [...ret, def];
            if (ret && Array.isArray(ret.items)) return { ...ret, items: [...ret.items, def] };
          } catch (e) {
            log.error("appending def failed", e);
          }
          return ret;
        });
        log.log(`Plugins entry wired via ${key}()`);
        return;
      }
    }

    // Shape B: a static array/object -> push directly.
    if (Array.isArray(registry.UserSettingsSections)) {
      registry.UserSettingsSections.push(def);
      log.log("Plugins entry pushed into UserSettingsSections");
      return;
    }

    log.error("[V1] settings registry shape not recognized; adjust on-device");
  },
});
