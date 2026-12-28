import { PAYMENT_ERROR } from "../settlement/payment-errors-core.js";

/** Persisted individual invoice states and private message decisions. */
export const INVOICE_STATUS = Object.freeze({
  PENDING: "pending",
  PARTIAL: "partial",
  PAID: "paid",
  DENIED: "denied",
  PROCESSING: "processing",
  INELIGIBLE: "ineligible",
  ...PAYMENT_ERROR,
});

export const RESPONSE_DECISION = Object.freeze({ ACCEPT: "accept", DENY: "deny", VIEW: "view" });
