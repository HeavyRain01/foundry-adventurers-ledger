import { RICH_DESCRIPTION } from "../core/description.js";

export const INVOICE_VERSION = 7;
export const REWARD_ON_FULFILLMENT = "onFulfillment";

const RESERVED_PATH_SEGMENTS = new Set(["__proto__", "prototype", "constructor"]);

export function currencyPathParts(path) {
  if (typeof path !== "string" || !/^system(?:\.[a-zA-Z][a-zA-Z_0-9]*)+$/.test(path)) return null;
  const parts = path.split(".");
  return parts.some((part) => RESERVED_PATH_SEGMENTS.has(part)) ? null : parts;
}

export function storedBalance(source, path) {
  const parts = currencyPathParts(path);
  if (!parts) return null;
  let balanceField = source;
  for (const part of parts) {
    if (
      balanceField === null ||
      typeof balanceField !== "object" ||
      !Object.hasOwn(balanceField, part)
    )
      return null;
    balanceField = balanceField[part];
  }
  return Number.isSafeInteger(balanceField) && balanceField >= 0 ? balanceField : null;
}

export function parseDescription(description, format) {
  const text = typeof description === "string" ? description.trim() : "";
  return text && text.length <= (format === RICH_DESCRIPTION ? 8000 : 500) ? text : null;
}

export function createSnapshot({
  actor,
  recipient,
  description,
  descriptionFormat,
  lines,
  catalog,
  rewards,
}) {
  return {
    version: INVOICE_VERSION,
    actorId: actor.id,
    actorName: actor.name,
    recipientId: recipient.id,
    recipientName: recipient.name,
    description,
    ...(descriptionFormat === RICH_DESCRIPTION && { descriptionFormat }),
    lines,
    rewardRelease: REWARD_ON_FULFILLMENT,
    ...(rewards?.length && { rewards }),
    ...(catalog && { catalog }),
  };
}

export function acceptsResponse(invoice) {
  return [
    "pending",
    "partial",
    "insufficient",
    "invalidContribution",
    "invalidCurrency",
    "invalidReward",
  ].includes(invoice?.status);
}

export function responseRetryKey(invoice) {
  if (!invoice || invoice.status === "pending") return null;
  return invoice.retryKey ?? `legacy:${invoice.responseId ?? invoice.id}`;
}

export function responseDecision(invoice, response, authorId, ownsActor) {
  if (!acceptsResponse(invoice) || authorId !== invoice.snapshot.recipientId) return null;
  if ((response.retryKey ?? null) !== responseRetryKey(invoice)) return null;
  if (!ownsActor) return "ineligible";
  if (response.decision === "deny") return "denied";
  if (response.decision === "accept") return "processing";
  return null;
}
