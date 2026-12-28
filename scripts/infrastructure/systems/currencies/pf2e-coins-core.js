const PF2E_COIN_IDS = Object.freeze({
  pp: "JuNPeK5Qm1w6wpb4",
  gp: "B6B7tBWJSqOBz5zz",
  sp: "5Ew82vBF9YfaiY9f",
  cp: "lzJ8AVhRcbFul5fh",
});

export function coinSource(unit) {
  return Object.hasOwn(PF2E_COIN_IDS, unit)
    ? "Compendium.pf2e.equipment-srd.Item." + PF2E_COIN_IDS[unit]
    : null;
}
