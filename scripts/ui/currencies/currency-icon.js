import { TENDER_MATCH } from "../../domains/currencies/tenders/tender-core.js";
import { bindImage } from "../catalog/services/service-media.js";
import { CURRENCY_ICON_FALLBACK } from "../../domains/currencies/tenders/currency-icons-core.js";
import {
  systemCurrencyIcon,
  visibleCurrencyItem,
} from "../../infrastructure/foundry/foundry-currencies.js";
import { observe, translate } from "../../infrastructure/foundry/client-messages.js";

export async function currencyIcon(kind, storage, override) {
  if (override) return { path: override, labelKey: "CurrencyCustomIcon" };

  const path = systemCurrencyIcon({
    kind,
    path: storage,
    match: { type: kind, value: storage },
  });

  if (path) return { path, labelKey: "CurrencySystemIcon" };
  if (kind === TENDER_MATCH.SOURCE) {
    const item = await visibleCurrencyItem(storage);

    if (item?.img) return { path: item.img, labelKey: "CurrencyItemIcon" };
  }

  return fallbackIcon();
}

function fallbackIcon() {
  return { path: CURRENCY_ICON_FALLBACK, labelKey: "CurrencyFallbackIcon" };
}

function bindPreview(row, override, reset) {
  const preview = row.querySelector("[data-currency-icon-preview]");
  const label = row.querySelector("[data-currency-icon-label]");
  const filename = row.querySelector("[data-currency-icon-path]");
  const kind = row.querySelector('[name="kind"]');
  const storage = row.querySelector('[name="storage"]');
  let revision = 0;

  function show(icon) {
    if (preview.getAttribute("src") !== icon.path) preview.src = icon.path;
    preview.hidden = false;
    label.textContent = translate(icon.labelKey);
    filename.textContent = icon.path;
  }

  async function refresh() {
    const current = ++revision;

    reset.disabled = !override.value;

    const selector =
      kind.value === TENDER_MATCH.SOURCE ? row.elements.sourceUuid.value : storage.value.trim();
    const icon = await currencyIcon(kind.value, selector, override.value);

    if (current === revision) show(icon);
  }

  preview.addEventListener("error", () => show(fallbackIcon()));
  kind.addEventListener("change", () => observe(refresh()));
  row.elements.sourceUuid.addEventListener("input", () => observe(refresh()));
  storage.addEventListener("input", () => observe(refresh()));
  observe(refresh());

  return refresh;
}

export function bindCurrencyIcon(row) {
  const override = row.querySelector('[name="icon"]');
  const choose = row.querySelector("[data-service-image]");
  const reset = row.querySelector("[data-currency-icon-reset]");

  bindImage(row, "icon");

  const refresh = bindPreview(row, override, reset);

  override.addEventListener("change", () => observe(refresh()));
  reset.addEventListener("click", () => {
    override.value = "";
    override.dispatchEvent(new Event("change", { bubbles: true }));
    choose.focus();
  });
}
