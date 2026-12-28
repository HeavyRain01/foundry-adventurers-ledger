export const CONVERSION_MODE = Object.freeze({ AUTO: "auto", ON: "on", OFF: "off" });

export const SPLIT_UNIT = Object.freeze({ EXACT: "exact", SMALLEST: "smallest" });

/** The absent or automatic choice inherits the campaign default. */
export function conversionsEnabled(mode, defaults) {
  return mode === CONVERSION_MODE.ON || (mode !== CONVERSION_MODE.OFF && defaults.conversions);
}
