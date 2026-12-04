// Metro module registry access.
//
// Our bundle is injected to run right AFTER Discord's main bundle (see the patcher:
// createAssetLoader$1.loadScript loads index.android.bundle, then plugins.hbc). So by
// the time we run, every module is already defined. We get metroRequire (`__r`) and
// walk the contiguous module-id space, requiring each once and indexing its exports.
//
// VERIFY ON-DEVICE: the require global name. Release RN/Hermes normally exposes
// `global.__r` (optionally with `global.__METRO_GLOBAL_PREFIX__`).
import { createLogger } from "./logger.js";

const log = createLogger("metro");

let requireFn = null;
const mods = []; // { id, exp }
let scanned = false;

export function init(g = globalThis) {
  const prefix = g.__METRO_GLOBAL_PREFIX__ || "";
  // only accept a real metro require (not a generic global `require`), so a failure
  // here is an honest "not found" signal rather than a false positive.
  requireFn = g[prefix + "__r"] || g.__r || g.metroRequire;
  return typeof requireFn === "function";
}

// Require one module id. Distinguish "unknown id" (end of registry) from a module
// whose factory happened to throw (still a valid id).
function req(id) {
  try {
    return { known: true, exp: requireFn(id) };
  } catch (e) {
    const m = (e && e.message) || "";
    if (/unknown module|Requiring unknown/i.test(m)) return { known: false };
    return { known: true, exp: undefined }; // factory threw; id is valid
  }
}

export function scan(maxGap = 1000, hardCap = 300000) {
  if (scanned) return mods.length;
  let gap = 0;
  for (let id = 0; id < hardCap && gap < maxGap; id++) {
    const r = req(id);
    if (!r.known) {
      gap++;
      continue;
    }
    gap = 0;
    if (r.exp) mods.push({ id, exp: r.exp });
  }
  scanned = true;
  log.log("indexed modules:", mods.length);
  return mods.length;
}

export function getModules() {
  return mods;
}

export function find(filter) {
  for (const m of mods) {
    try {
      if (filter(m.exp)) return m.exp;
      if (m.exp.default && filter(m.exp.default)) return m.exp.default;
    } catch {}
  }
  return undefined;
}

export function findAll(filter) {
  const out = [];
  for (const m of mods) {
    try {
      if (filter(m.exp)) out.push(m.exp);
      else if (m.exp.default && filter(m.exp.default)) out.push(m.exp.default);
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
