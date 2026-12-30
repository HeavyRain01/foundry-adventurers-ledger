import { translate } from "../../infrastructure/foundry/client-messages.js";
import {
  cachedTermMetrics,
  documentTermCache,
  measureTermMetrics,
  termContentKey,
} from "./transaction-term-metrics.js";

const mounted = new Set();
const pending = new Set();
let observer;
let textMeasure;
let settleTimer;
const RESIZE_SETTLE_MS = 300;

function moreWidth(metrics, count) {
  if (!metrics.moreWidths.has(count)) {
    textMeasure ??= document.createElement("canvas").getContext("2d");
    textMeasure.font = metrics.face;

    const label = translate("HistoryMoreTerms", { count });

    metrics.moreWidths.set(count, textMeasure.measureText(label).width);
  }

  return metrics.moreWidths.get(count);
}

function visibleCount(metrics, available, limit) {
  const { widths, gap } = metrics;
  let used = 0;
  let visible = 1;

  for (const [index, width] of widths.entries()) {
    if (index >= limit) break;
    used += width + (index ? gap : 0);
    if (used > available) break;

    const hidden = widths.length - index - 1;

    if (!hidden || used + gap + moreWidth(metrics, hidden) <= available) visible = index + 1;
  }

  return visible;
}

function applyFit(strip, count) {
  const { entries, more } = strip;
  const previous = strip.count ?? entries.length;

  if (previous === count) return;

  const focused = strip.ownerDocument.activeElement;
  const losingFocus =
    count < previous && entries.slice(count, previous).some((entry) => entry.contains(focused));

  if (count < previous) strip.overflow.prepend(...entries.slice(count, previous));
  else more.before(...entries.slice(previous, count));
  strip.count = count;

  const hidden = entries.length - count;

  more.hidden = !hidden;
  if (hidden) {
    more.textContent = translate("HistoryMoreTerms", { count: hidden });

    const heading = strip.previousElementSibling.textContent.trim();

    more.setAttribute("aria-label", translate("HistoryMoreTermsNamed", { count: hidden, heading }));
  }
  if (losingFocus) more.focus({ preventScroll: true });
  if (!hidden && focused === more)
    strip.closest("article").querySelector("[data-history-open]").focus({ preventScroll: true });
}

// Measure all newly mounted rows together. Subsequent resizes use observer widths and cached metrics.
function flush() {
  for (const strip of pending) strip.metrics ??= cachedTermMetrics(strip);

  const measuring = [...pending].filter((strip) => !strip.metrics);

  for (const strip of measuring) {
    strip.toggleAttribute("data-measuring", true);
    strip.more.before(strip.overflow);
  }

  const updates = [];

  for (const strip of pending) {
    const available = strip.available ?? parseFloat(getComputedStyle(strip).width);

    if (!(available > 0) || (!strip.metrics && !strip.getClientRects().length)) continue;
    strip.metrics ??= measureTermMetrics(strip);

    const limit = Number(strip.dataset.previewLimit) || Infinity;

    updates.push([strip, visibleCount(strip.metrics, available, limit)]);
  }
  pending.clear();
  for (const strip of measuring) {
    strip.removeAttribute("data-measuring");
    strip.overflow.append(...strip.entries.slice(strip.count));
  }
  for (const [strip, count] of updates) applyFit(strip, count);
}

function resize(changes) {
  let changed = false;

  for (const { target, contentRect } of changes) {
    if (target.available === contentRect.width) continue;
    target.available = contentRect.width;
    if (contentRect.width) {
      pending.add(target);
      changed = true;
    } else pending.delete(target);
  }
  if (!changed) return;
  clearTimeout(settleTimer);
  settleTimer = setTimeout(flush, RESIZE_SETTLE_MS);
}

function refreshFonts() {
  for (const strip of mounted) {
    strip.metrics = null;
    if (strip.available) pending.add(strip);
  }
  flush();
}

export function mountHistoryRows(results, body) {
  results.replaceChildren(...body.children);
  flush();
}

function prepareStrip(strip) {
  strip.more = strip.querySelector("[data-term-more]");
  if (!strip.more) return false;
  strip.overflow = strip.querySelector("[data-term-overflow]").content;

  const visible = [...strip.querySelectorAll(".invoices-transaction-term-preview__entry")];

  strip.count = visible.length;
  strip.entries = [...visible, ...strip.overflow.children];
  if (strip.entries.length < 2) return false;
  strip.contentKey = termContentKey(strip.entries);
  strip.available = undefined;
  strip.metrics = null;

  return true;
}

export function registerTermPreview() {
  if (customElements.get("invoices-term-strip")) return;
  documentTermCache(document);
  observer = new ResizeObserver(resize);
  customElements.define(
    "invoices-term-strip",
    class extends HTMLElement {
      connectedCallback() {
        if (!prepareStrip(this)) return;
        if (!mounted.size) document.fonts.addEventListener("loadingdone", refreshFonts);
        mounted.add(this);
        pending.add(this);
        observer.observe(this);
      }
      disconnectedCallback() {
        observer.unobserve(this);
        pending.delete(this);
        mounted.delete(this);
        if (!mounted.size) document.fonts.removeEventListener("loadingdone", refreshFonts);
      }
    },
  );
}
