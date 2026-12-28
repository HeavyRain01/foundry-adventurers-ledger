export const CURRENCY_ICON_FALLBACK = "icons/commodities/currency/coins-plain-stack-gold.webp";

/** Keep an explicit icon ahead of the provider's default and generic coin. */
export function currencyIconPath(override, providerIcon) {
  return override || providerIcon || CURRENCY_ICON_FALLBACK;
}
