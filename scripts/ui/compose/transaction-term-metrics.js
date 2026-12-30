const documents = new WeakMap();
const MAX_ROWS = 2048;

export function documentTermCache(document) {
  let cache = documents.get(document);

  if (cache) return cache;
  cache = new Map();
  documents.set(document, cache);
  document.fonts.addEventListener("loadingdone", () => cache.clear());

  return cache;
}

export function termContentKey(entries) {
  return JSON.stringify(
    entries.map((entry) => [
      entry.textContent.trim(),
      Boolean(entry.querySelector("img")),
      Boolean(entry.querySelector("button")),
    ]),
  );
}

export function cachedTermMetrics(strip) {
  const style = getComputedStyle(strip.more);
  const face = [style.fontStyle, style.fontWeight, style.fontSize, style.fontFamily].join(" ");
  const gap = parseFloat(getComputedStyle(strip).columnGap);
  const key = JSON.stringify([strip.contentKey, face, style.letterSpacing, gap, game.i18n.lang]);
  const cache = documentTermCache(strip.ownerDocument);

  strip.measurement = { cache, key, face, gap };

  const metrics = cache.get(key);

  if (metrics) {
    cache.delete(key);
    cache.set(key, metrics);
  }

  return metrics;
}

export function measureTermMetrics(strip) {
  const { cache, key, face, gap } = strip.measurement;

  if (cache.has(key)) return cache.get(key);

  const widths = strip.entries.map((entry) => entry.offsetWidth);
  const metrics = { widths, face, gap, moreWidths: new Map() };

  if (widths.every((width) => width > 0)) {
    cache.set(key, metrics);
    if (cache.size > MAX_ROWS) cache.delete(cache.keys().next().value);
  }

  return metrics;
}
