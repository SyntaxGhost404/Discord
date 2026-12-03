// Persisted plugin enable/disable state.
// VERIFY ON-DEVICE: Discord Android stores prefs in MMKV; the RN-facing module may
// be an AsyncStorage-compatible wrapper (getItem/setItem) or a custom store. We probe
// for an AsyncStorage-like module and fall back to in-memory if none is found.
import { findByProps } from "./runtime/metro.js";
import { createLogger } from "./runtime/logger.js";

const log = createLogger("storage");
const KEY = "qol_plugins_enabled";
let backend = null;

function getBackend() {
  if (backend) return backend;
  const as = findByProps("getItem", "setItem", "removeItem");
  if (as) {
    backend = {
      get: (k) => Promise.resolve(as.getItem(k)),
      set: (k, v) => Promise.resolve(as.setItem(k, v)),
    };
  } else {
    const mem = globalThis.__qol_mem || (globalThis.__qol_mem = {});
    backend = {
      get: (k) => Promise.resolve(mem[k]),
      set: (k, v) => {
        mem[k] = v;
        return Promise.resolve();
      },
    };
    log.warn("no persistent storage module found; using in-memory fallback");
  }
  return backend;
}

export async function loadEnabled() {
  try {
    const raw = await getBackend().get(KEY);
    return raw ? JSON.parse(raw) : {};
  } catch (e) {
    log.error("loadEnabled failed", e);
    return {};
  }
}

export async function saveEnabled(map) {
  try {
    await getBackend().set(KEY, JSON.stringify(map));
  } catch (e) {
    log.error("saveEnabled failed", e);
  }
}
