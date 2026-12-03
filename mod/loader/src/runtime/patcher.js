// Minimal function patcher: before / instead / after, multiple hooks per method.
// Each returns an unpatch function. (spitroast-style, trimmed for this loader.)
//
// before(obj,key,fn): fn(args) -> optionally return a new args array
// instead(obj,key,fn): fn(args, original) -> return value (last-registered wins)
// after(obj,key,fn): fn(args, ret) -> optionally return a replacement ret

const patched = new WeakMap(); // obj -> Map(key -> record)

function record(obj, key) {
  let byKey = patched.get(obj);
  if (!byKey) {
    byKey = new Map();
    patched.set(obj, byKey);
  }
  let rec = byKey.get(key);
  if (rec) return rec;

  const original = obj[key];
  if (typeof original !== "function") {
    throw new Error(`cannot patch "${String(key)}": not a function`);
  }

  rec = { original, before: [], instead: [], after: [] };
  const wrapper = function (...args) {
    let a = args;
    for (const h of rec.before) {
      try {
        const r = h.call(this, a);
        if (Array.isArray(r)) a = r;
      } catch {}
    }
    let ret;
    if (rec.instead.length) {
      const h = rec.instead[rec.instead.length - 1];
      ret = h.call(this, a, rec.original);
    } else {
      ret = rec.original.apply(this, a);
    }
    for (const h of rec.after) {
      try {
        const r = h.call(this, a, ret);
        if (r !== undefined) ret = r;
      } catch {}
    }
    return ret;
  };

  try {
    Object.defineProperty(obj, key, {
      value: wrapper,
      configurable: true,
      writable: true,
    });
  } catch {
    obj[key] = wrapper;
  }
  rec.wrapper = wrapper;
  byKey.set(key, rec);
  return rec;
}

function add(list, hook) {
  list.push(hook);
  return () => {
    const i = list.indexOf(hook);
    if (i >= 0) list.splice(i, 1);
  };
}

export const before = (obj, key, hook) => add(record(obj, key).before, hook);
export const instead = (obj, key, hook) => add(record(obj, key).instead, hook);
export const after = (obj, key, hook) => add(record(obj, key).after, hook);
