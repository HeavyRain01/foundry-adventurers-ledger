import { validAmount } from "../core/amount.js";
import { MODULE_ID } from "../core/identity.js";
import { itemWriteAmount, storedItemBalance } from "./invoice-core.js";
import { MAX_REWARD_LINES, validRewardQuote } from "./reward-core.js";
import { lootSelection } from "../core/loot.js";
import { resolveInvoiceLoot } from "./loot-service.js";
import { isItemSource, selectedCurrency } from "./tender-core.js";

import { PF2E_COIN_IDS } from "./pf2e-coins-core.js";
const PF2E_REPLACEMENT_TYPES = ["ancestry", "background", "class", "heritage", "deity"];
export const REWARD_FLAG = "rewardWrite";

function cleanEffect(effect) {
  const { _id: documentId, _stats: sourceStats, origin, start, ...documentSource } = effect;
  if (documentSource.duration) documentSource.duration.expired = false;
  return documentSource;
}

function copySource(document) {
  const {
    _id: documentId,
    _stats: sourceStats,
    folder,
    ownership,
    sort,
    ...documentSource
  } = document.toObject();
  if (document.documentName === "ActiveEffect")
    return { ...cleanEffect(documentSource), transfer: false };
  if (documentSource.effects) documentSource.effects = documentSource.effects.map(cleanEffect);
  for (const field of ["container", "containerId"])
    if (Object.hasOwn(documentSource.system ?? {}, field)) documentSource.system[field] = null;
  const pf2eFlags = documentSource.flags?.pf2e;
  if (game.system.id === "pf2e" && pf2eFlags) {
    delete pf2eFlags.grantedBy;
    delete pf2eFlags.itemGrants;
  }
  return documentSource;
}

function approvedDocument(document) {
  if (document instanceof foundry.documents.Item) {
    const unsupported =
      game.system.id === "pf2e" &&
      (PF2E_REPLACEMENT_TYPES.includes(document.type) ||
        typeof document.createGrantedItems === "function" ||
        document.system.rules?.some((rule) => rule.key === "GrantItem"));
    return document.visible && !unsupported;
  }
  return (
    game.system.id !== "pf2e" &&
    document instanceof foundry.documents.ActiveEffect &&
    Boolean(document.parent?.visible)
  );
}

export async function visibleRewardSource(uuid) {
  if (typeof uuid !== "string") return null;
  const document = await foundry.utils.fromUuid(uuid).catch(() => null);
  return approvedDocument(document) ? document : null;
}

function rewardQuantityPath(documentSource, tender) {
  const standard = Object.hasOwn(documentSource.system ?? {}, "quantity")
    ? "system.quantity"
    : null;
  return tender?.path ?? standard;
}

async function sourceReward(uuid, amount, tender) {
  const document = await visibleRewardSource(uuid);
  if (!document) return null;
  const documentSource = copySource(document);
  const effect = document.documentName === "ActiveEffect" || document.type === "effect";
  const path = document.documentName === "Item" ? rewardQuantityPath(documentSource, tender) : null;
  if (path && storedItemBalance(documentSource, path) === null) return null;
  if (document.documentName === "Item") {
    const sourceId =
      document.getFlag("core", "sourceId") ?? document.toObject()._stats?.compendiumSource;
    const shared = [tender?.match.value, sourceId, uuid].find(isItemSource);
    if (shared) foundry.utils.setProperty(documentSource, "flags.core.sourceId", shared);
  }
  return {
    kind: tender ? "currency" : effect ? "effect" : "item",
    label: tender?.label ?? document.name,
    sourceId: document.uuid,
    documentType: document.documentName,
    data: documentSource,
    path,
    ...(path && tender?.path === null && { individual: true }),
    amount,
  };
}

async function resolveLine(selection, tenders) {
  if (Object.hasOwn(selection, "lootTableUuid")) return lootSelection(selection);
  const amount = Number(selection.amount);
  const tender = selectedCurrency(tenders, selection.tenderId);
  if (!validAmount(selection.amount, tender?.precision)) return null;
  if (!selection.tenderId) {
    const uuid = selection.uuid?.trim();
    return uuid && uuid.length <= 250 ? sourceReward(uuid, amount) : null;
  }
  if (tender?.kind === "actor") return { ...tender, amount };
  if (tender?.match.type === "source") return sourceReward(tender.match.value, amount, tender);
  if (game.system.id !== "pf2e" || tender?.match.type !== "pf2eCoin") return null;
  const coinId = PF2E_COIN_IDS[tender.match.value];
  return sourceReward(`Compendium.pf2e.equipment-srd.Item.${coinId}`, amount, tender);
}

export async function resolveRewards(selections, tenders) {
  if (!game.user.isGM || !Array.isArray(selections) || selections.length > MAX_REWARD_LINES)
    return null;
  const lines = await Promise.all(
    selections.map(async (selection) => {
      const line = await resolveLine(selection, tenders);
      return line && selection.secret === true ? { ...line, secret: true } : line;
    }),
  );
  return lines.includes(null) || !validRewardQuote(lines) ? null : lines;
}

async function rollLoot(uuid) {
  const table = await foundry.utils.fromUuid(uuid);
  if (!table?.visible || table.documentName !== "RollTable") return null;
  const { results } = await table.roll({ normalize: false });
  return results;
}

export async function resolveFoundryLoot(snapshot) {
  if (!game.user.isGM) return null;
  try {
    return await resolveInvoiceLoot(snapshot, rollLoot, sourceReward);
  } catch {
    return null;
  }
}

function creationSource(step, rewards) {
  const documentSource = structuredClone(rewards[step.rewardIndex].data);
  documentSource._id = step.documentId;
  foundry.utils.setProperty(documentSource, `flags.${MODULE_ID}.${REWARD_FLAG}`, step.documentId);
  if (step.path)
    foundry.utils.setProperty(
      documentSource,
      step.path,
      itemWriteAmount(documentSource, step.path, step.after),
    );
  return documentSource;
}

function canGrantPf2eItem(actor, item) {
  return (
    actor.checkItemValidity(item) &&
    (!item.isOfType("affliction", "condition", "effect") || !actor.isImmuneTo(item)) &&
    (!item.isOfType("condition") || actor.isAffectedBy(item))
  );
}

export function canCreateReward(actor, step, rewards) {
  const documentClass = CONFIG[step.documentType]?.documentClass;
  if (!documentClass?.canUserCreate(game.user) || !actor.canUserModify(game.user, "update"))
    return false;
  if (game.system.id === "pf2e" && step.documentType === "ActiveEffect") return false;
  try {
    const candidate = new documentClass(creationSource(step, rewards), {
      parent: actor,
      strict: true,
    });
    if (game.system.id === "pf2e" && !canGrantPf2eItem(actor, candidate)) return false;
    return (
      candidate.validate({ strict: true }) &&
      (!step.path || storedItemBalance(candidate.toObject(), step.path) === step.after)
    );
  } catch {
    return false;
  }
}

export async function createReward(actor, step, rewards) {
  const created = await actor.createEmbeddedDocuments(
    step.documentType,
    [creationSource(step, rewards)],
    { keepId: true },
  );
  return Boolean(created?.some((document) => document.id === step.documentId));
}
