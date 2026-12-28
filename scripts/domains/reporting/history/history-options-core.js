export const HISTORY_TYPE = Object.freeze({
  REGULAR: "regular",
  MASS: "mass",
  RECURRING: "recurring",
  SHARED: "shared",
  COMBINED: "combined",
});

export const HISTORY_CLOCK = Object.freeze({ GAME: "game", REAL: "real" });

export const HISTORY_ORDER = Object.freeze({ NEWEST: "newest", OLDEST: "oldest" });

export const UNGROUPED = "none";

export const HISTORY_OUTCOME = Object.freeze({
  PAID: "paid",
  ACCEPTED: "accepted",
  PAYMENT_ISSUE: "paymentIssue",
});

export const HISTORY_SIDE = Object.freeze({ PRICE: "price", REWARDS: "rewards" });

export function historyTypes(isGM) {
  const { REGULAR, MASS, RECURRING, SHARED } = HISTORY_TYPE;

  return isGM ? [REGULAR, MASS, RECURRING, SHARED] : [REGULAR, RECURRING, SHARED];
}
