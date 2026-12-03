// Plugin registry: define plugins, start the enabled ones, toggle at runtime.
//
// A plugin is: { id, name, description?, defaultEnabled?, core?, start(), stop() }
//   core:true          -> always runs (e.g. the Plugins settings entry), not user-toggleable
//   defaultEnabled:true -> on by default until the user flips it
import { createLogger } from "./runtime/logger.js";
import { loadEnabled, saveEnabled } from "./storage.js";

const log = createLogger("plugins");
const plugins = new Map(); // id -> plugin
const started = new Set();
let enabledMap = {}; // id -> bool (user overrides)

export function definePlugin(p) {
  if (!p || !p.id) throw new Error("plugin needs an id");
  plugins.set(p.id, p);
  return p;
}

export function getPlugins() {
  return [...plugins.values()];
}

export function getUserPlugins() {
  return getPlugins().filter((p) => !p.core);
}

export function isEnabled(id) {
  const p = plugins.get(id);
  if (!p) return false;
  if (p.core) return true;
  return id in enabledMap ? !!enabledMap[id] : !!p.defaultEnabled;
}

export async function init() {
  enabledMap = await loadEnabled();
  for (const p of plugins.values()) {
    if (p.core || isEnabled(p.id)) start(p.id);
  }
  log.log(`init: ${started.size}/${plugins.size} plugins started`);
}

export function start(id) {
  const p = plugins.get(id);
  if (!p || started.has(id)) return;
  try {
    p.start && p.start();
    started.add(id);
    log.log("started", id);
  } catch (e) {
    log.error("start failed", id, e);
  }
}

export function stop(id) {
  const p = plugins.get(id);
  if (!p || p.core || !started.has(id)) return;
  try {
    p.stop && p.stop();
  } catch (e) {
    log.error("stop failed", id, e);
  }
  started.delete(id);
}

export async function setEnabled(id, on) {
  const p = plugins.get(id);
  if (!p || p.core) return;
  enabledMap[id] = on;
  await saveEnabled(enabledMap);
  on ? start(id) : stop(id);
}
