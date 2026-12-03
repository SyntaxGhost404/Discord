// Metro module registry: capture every module factory, then find modules by their
// exports and run work after Discord's main bundle has set the app up.
//
// VERIFY ON-DEVICE: the global names below. In a release RN/Hermes build the define
// / require globals are normally `global.__d` / `global.__r`, optionally with
// `global.__METRO_GLOBAL_PREFIX__`. Confirm on a real bundle before trusting filters.
import { createLogger } from "./logger.js";
import { instead } from "./patcher.js";

const log = createLogger("metro");

let registry = null; // id -> { factory, deps }
let requireFn = null; // metroRequire
const cache = new Map(); // id -> exports (undefined if require failed)

// Must run BEFORE Discord's main bundle so every __d call is captured.
export function installCapture(g = globalThis) {
  const prefix = g.__METRO_GLOBAL_PREFIX__ || "";
  const dKey = prefix + "__d";
  const rKey = prefix + "__r";
  const orig_d = g[dKey];
  requireFn = g[rKey];
  if (typeof orig_d !== "function" || typeof requireFn !== "function") {
    log.error(`Metro globals missing (${dKey}/${rKey}); loader must run before main bundle`);
    return false;
  }
  registry = new Map();
  g[dKey] = function (factory, moduleId, deps) {
    registry.set(moduleId, { factory, deps });
    return orig_d.apply(this, arguments);
  };
  log.log("registry capture installed");
  return true;
}

export function requireModule(id) {
  if (cache.has(id)) return cache.get(id);
  let exp;
  try {
    exp = requireFn(id);
  } catch {
    exp = undefined;
  }
  cache.set(id, exp);
  return exp;
}

// Lazily require modules and return the first whose exports (or .default) pass filter.
export function find(filter) {
  if (!registry) return undefined;
  for (const id of registry.keys()) {
    const exp = requireModule(id);
    if (!exp) continue;
    try {
      if (filter(exp)) return exp;
      if (exp.default && filter(exp.default)) return exp.default;
    } catch {}
  }
  return undefined;
}

export function findAll(filter) {
  const out = [];
  if (!registry) return out;
  for (const id of registry.keys()) {
    const exp = requireModule(id);
    if (!exp) continue;
    try {
      if (filter(exp)) out.push(exp);
      else if (exp.default && filter(exp.default)) out.push(exp.default);
    } catch {}
  }
  return out;
}

export const findByProps = (...props) =>
  find((m) => m && props.every((p) => m[p] !== undefined));

export const findByName = (name, useDefault = true) =>
  find((m) => {
    const t = useDefault && m && m.default ? m.default : m;
    return t && t.name === name;
  });

export const findByStoreName = (name) =>
  find((m) => {
    try {
      return m && typeof m.getName === "function" && m.getName() === name;
    } catch {
      return false;
    }
  });

// Run cb once, after the main bundle has set up the app.
// Strategy: hook AppRegistry.runApplication; fall back to a timer.
export function afterMainBundle(cb) {
  let done = false;
  const run = () => {
    if (done) return;
    done = true;
    try {
      cb();
    } catch (e) {
      log.error("afterMainBundle callback failed", e);
    }
  };
  const setTimeout = globalThis.setTimeout || ((f) => f());
  let tries = 0;
  const attempt = () => {
    if (done) return;
    const AppRegistry = findByProps("registerComponent", "runApplication");
    if (AppRegistry) {
      instead(AppRegistry, "runApplication", (args, orig) => {
        const r = orig.apply(AppRegistry, args);
        run();
        return r;
      });
      return;
    }
    if (++tries <= 80) setTimeout(attempt, 100);
  };
  setTimeout(attempt, 0);
  setTimeout(run, 10000); // absolute fallback
}
