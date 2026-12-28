import { PLAYER_ALERT } from "../domains/notifications/notification-options-core.js";
import { amountUnits } from "../core/amount.js";
import { RICH_DESCRIPTION, descriptionLimit } from "../core/description.js";

export const INVOICE_VERSION = 8;

export const REWARD_ON_FULFILLMENT = "onFulfillment";

const RESERVED_PATH_SEGMENTS = new Set(["__proto__", "prototype", "constructor"]);

export function currencyPathParts(path) {
  if (typeof path !== "string" || !/^system(?:\.[a-zA-Z][a-zA-Z_0-9]*)+$/.test(path)) return null;

  const parts = path.split(".");

  return parts.some((part) => RESERVED_PATH_SEGMENTS.has(part)) ? null : parts;
}

function balanceAt(source, path) {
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

  return balanceField;
}

// Manual cash fields can use plain decimal text. Never parse formatted money,
// notes, localized separators or expressions as a spendable balance.
export function storedBalance(source, path, precision = 0) {
  const balance = balanceAt(source, path);

  if (typeof balance === "string" && !/^\d+(?:\.\d{1,2})?$/.test(balance)) return null;

  return amountUnits(balance, precision) === null ? null : Number(balance);
}

export function actorWriteAmount(source, path, amount) {
  return typeof balanceAt(source, path) === "string" ? String(amount) : amount;
}

export function storedItemBalance(source, path) {
  const quantity = source.system?.quantity;

  if (path === "system.quantity" && typeof quantity === "string" && /^\d+$/.test(quantity)) {
    const amount = Number(quantity);

    return Number.isSafeInteger(amount) ? amount : null;
  }

  return typeof balanceAt(source, path) === "number" ? storedBalance(source, path) : null;
}

export function itemWriteAmount(source, path, amount) {
  return path === "system.quantity" && typeof source.system?.quantity === "string"
    ? String(amount)
    : amount;
}

export function parseDescription(description, format) {
  if (description == null) return "";
  if (typeof description !== "string") return null;

  const text = description.trim();

  return text.length <= descriptionLimit(format) ? text : null;
}

function policyFields({ conversions, allowChange, extraCurrencies, currencyPolicy }) {
  if (currencyPolicy) return { currencyPolicy };
  if (!conversions && !extraCurrencies?.length && allowChange == null) return {};

  return { currencyPolicy: { conversions, allowChange, extraCurrencies } };
}

function snapshotReferences({ listReference, linkedVersions }) {
  const versions = linkedVersions?.filter((row) => row.kind !== "recipientList");
  const list = listReference ?? linkedVersions?.find((row) => row.kind === "recipientList");

  return {
    ...(list && { listReference: { id: list.id, name: list.name } }),
    ...(versions?.length && { linkedVersions: versions }),
  };
}

export function createSnapshot(details) {
  const { actor, recipient, description, descriptionFormat, lines, catalog, category, rewards } =
    details;
  const { title, image, scheduledTime } = details;

  return {
    version: INVOICE_VERSION,
    actorId: actor.id,
    actorName: actor.name,
    recipientId: recipient.id,
    recipientName: recipient.name,
    description,
    ...(typeof title === "string" && title.trim() && { title: title.trim().slice(0, 200) }),
    ...(typeof image === "string" && image && { image }),
    ...(typeof scheduledTime === "string" && scheduledTime && { scheduledTime }),
    ...(descriptionFormat === RICH_DESCRIPTION && { descriptionFormat }),
    lines,
    ...(details.exchange && { exchange: details.exchange }),
    ...policyFields(details),
    rewardRelease: REWARD_ON_FULFILLMENT,
    ...(rewards?.length && { rewards }),
    ...(catalog && { catalog }),
    ...snapshotReferences(details),
    ...(category && { category: issuedCategory(category) }),
    ...(details.playerAlert === PLAYER_ALERT.OPEN && { playerAlert: PLAYER_ALERT.OPEN }),
  };
}

function issuedCategory({ id: categoryId, name, journalId, image, color }) {
  return {
    id: categoryId,
    name,
    ...(journalId && { journalId }),
    ...(image && { image }),
    ...(color && { color }),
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

export function responseComment(response) {
  return typeof response.comment === "string" ? response.comment.trim() : "";
}

export function responseDecision(invoice, response, authorId, ownsActor) {
  if (!acceptsResponse(invoice) || authorId !== invoice.snapshot.recipientId) return null;
  if ((response.retryKey ?? null) !== responseRetryKey(invoice)) return null;
  if (response.decision === "deny" && !responseComment(response)) return null;
  if (!ownsActor) return "ineligible";
  if (response.decision === "deny") return "denied";
  if (response.decision === "accept") return "processing";

  return null;
}
