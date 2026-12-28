const METALS = {
  cp: "copper",
  sp: "silver",
  ep: "electrum",
  gp: "gold",
  pp: "platinum",
};

export function metal(unit) {
  return Object.hasOwn(METALS, unit) ? METALS[unit] : null;
}

export function actorUnit({ kind, path }) {
  return kind === "actor" && /^system\.currency\.([^.]+)$/.exec(path)?.[1];
}

export function actorCurrency(unit, label) {
  return { kind: "actor", path: "system.currency." + unit, label };
}
