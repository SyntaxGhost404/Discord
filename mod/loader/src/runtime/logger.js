const PREFIX = "[QoL]";

export function createLogger(tag) {
  const t = tag ? `${PREFIX}[${tag}]` : PREFIX;
  const c = globalThis.console || {};
  const call = (fn, args) => {
    try {
      if (typeof fn === "function") fn(t, ...args);
    } catch {}
  };
  return {
    log: (...a) => call(c.log, a),
    warn: (...a) => call(c.warn || c.log, a),
    error: (...a) => call(c.error || c.log, a),
  };
}

export const log = createLogger();
