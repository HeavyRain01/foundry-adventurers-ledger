/** Reasons a wallet or grant plan cannot be applied, also stored on retryable invoices. */
export const PAYMENT_ERROR = Object.freeze({
  INVALID_CURRENCY: "invalidCurrency",
  INVALID_CONTRIBUTION: "invalidContribution",
  INVALID_REWARD: "invalidReward",
  INSUFFICIENT: "insufficient",
});
