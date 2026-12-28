const RESERVED_PATH_SEGMENTS = new Set(["__proto__", "prototype", "constructor"]);

export function currencyPathParts(path) {
  if (typeof path !== "string" || !/^system(?:\.[a-zA-Z][a-zA-Z_0-9]*)+$/.test(path)) return null;

  const parts = path.split(".");

  return parts.some((part) => RESERVED_PATH_SEGMENTS.has(part)) ? null : parts;
}
