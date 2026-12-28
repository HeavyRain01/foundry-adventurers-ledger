import { PLAYER_ALERT } from "../domains/notifications/notification-options-core.js";
import { RICH_DESCRIPTION, descriptionLimit } from "../core/description.js";

export const INVOICE_VERSION = 8;

export const REWARD_ON_FULFILLMENT = "onFulfillment";

export function priceLines(snapshot) {
  return snapshot.version === 1 ? [{ ...snapshot.price, kind: "actor" }] : snapshot.lines;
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
