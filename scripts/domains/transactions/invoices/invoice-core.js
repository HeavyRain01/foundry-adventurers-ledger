import { INVOICE_STATUS, RESPONSE_DECISION } from "./invoice-options-core.js";
import { PLAYER_ALERT } from "../../notifications/notification-options-core.js";
import { RICH_DESCRIPTION, descriptionLimit } from "../../../core/description.js";

const TITLE_LIMIT = 200;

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
    ...(typeof title === "string" && title.trim() && { title: title.trim().slice(0, TITLE_LIMIT) }),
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
    INVOICE_STATUS.PENDING,
    INVOICE_STATUS.PARTIAL,
    INVOICE_STATUS.INSUFFICIENT,
    INVOICE_STATUS.INVALID_CONTRIBUTION,
    INVOICE_STATUS.INVALID_CURRENCY,
    INVOICE_STATUS.INVALID_REWARD,
  ].includes(invoice?.status);
}

export function responseRetryKey(invoice) {
  if (!invoice || invoice.status === INVOICE_STATUS.PENDING) return null;

  return invoice.retryKey ?? `legacy:${invoice.responseId ?? invoice.id}`;
}

export function responseComment(response) {
  return typeof response.comment === "string" ? response.comment.trim() : "";
}

export function responseDecision(invoice, response, authorId, ownsActor) {
  if (!acceptsResponse(invoice) || authorId !== invoice.snapshot.recipientId) return null;
  if ((response.retryKey ?? null) !== responseRetryKey(invoice)) return null;
  if (response.decision === RESPONSE_DECISION.DENY && !responseComment(response)) return null;
  if (!ownsActor) return INVOICE_STATUS.INELIGIBLE;
  if (response.decision === RESPONSE_DECISION.DENY) return INVOICE_STATUS.DENIED;
  if (response.decision === RESPONSE_DECISION.ACCEPT) return INVOICE_STATUS.PROCESSING;

  return null;
}
