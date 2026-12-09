import { supportsFractionalCurrency } from "./currency-setting.js";
import { amountUnits } from "../core/amount.js";
import { MODULE_ID } from "../core/identity.js";
import { canCreateReward, createReward, REWARD_FLAG } from "./foundry-rewards.js";
import {
  currencyPathParts,
  itemWriteAmount,
  storedBalance,
  storedItemBalance,
} from "./invoice-core.js";
import { resourceBalance } from "./payment-core.js";
import { isItemSource, normalizeTender } from "./tender-core.js";

const QUANTITY = "system.quantity";

function itemSources(item, source) {
  return [
    item.getFlag("core", "sourceId"),
    source._stats?.compendiumSource,
    source._stats?.duplicateSource,
  ].filter((sourceId) => sourceId != null);
}

function inventoryItem(item) {
  const source = item.toObject();
  return {
    id: item.id,
    name: item.name,
    source,
    sourceId: itemSources(item, source)[0],
    coin: game.system.id === "pf2e" && item.isCoinage ? item.unit : null,
    quantityPath: Object.hasOwn(source.system ?? {}, "quantity") ? QUANTITY : null,
    containerId: source.system?.containerId ?? source.system?.container,
  };
}

export function paymentState(actor) {
  const inventory = Array.from(actor.items, inventoryItem);
  const containers = new Set(inventory.map((item) => item.containerId));
  for (const item of inventory) item.hasContents = containers.has(item.id);
  const actorSource = storedActorSource(actor);
  const rewardDocuments = new Map([
    ...inventory.map((item) => rewardIdentity("Item", item.id, item.source)),
    ...(actorSource.effects ?? []).map((effect) =>
      rewardIdentity("ActiveEffect", effect._id, effect),
    ),
  ]);
  return {
    actorSource,
    inventory,
    rewardDocuments,
    balancePrecision: (path) => (supportsFractionalCurrency("actor", path) ? 2 : 0),
  };
}

function storedActorSource(actor) {
  const source = actor.toObject();
  if (game.system.id !== "dnd5e" || !source.system.currency || !actor.system.currency)
    return source;
  // dnd5e's currency mapping supplies zeros for omitted, configured denominations.
  for (const unit of Object.keys(CONFIG.DND5E.currencies)) {
    if (!Object.hasOwn(source.system.currency, unit) && Object.hasOwn(actor.system.currency, unit))
      source.system.currency[unit] = 0;
  }
  return source;
}

function rewardIdentity(documentType, documentId, source) {
  return [
    `${documentType}.${documentId}`,
    {
      receipt: source.flags?.[MODULE_ID]?.[REWARD_FLAG],
      source,
    },
  ];
}

export async function droppedItemTender(event) {
  const dragData = foundry.applications.ux.TextEditor.implementation.getDragEventData(event);
  if (dragData.type !== "Item" || typeof dragData.uuid !== "string") return null;
  return itemTender(dragData.uuid);
}

export async function itemTender(uuid) {
  const item = await foundry.utils.fromUuid(uuid).catch(() => null);
  if (!(item instanceof foundry.documents.Item) || !item.visible) return null;
  const source = item.toObject();
  const sourceId = [...itemSources(item, source), item.uuid].find(isItemSource);
  const tender = normalizeTender({
    kind: "item",
    label: item.name,
    path: Object.hasOwn(source.system ?? {}, "quantity") ? QUANTITY : null,
    match: { type: "source", value: sourceId },
  });
  return tender && { ...tender, img: item.img };
}

function validStep(step) {
  return (
    amountUnits(step.after, step.precision) !== null &&
    step.after >= 0 &&
    (currencyPathParts(step.path) ||
      (step.kind === "item" && step.after === 0 && step.path === null))
  );
}

export function canApplyPayment(actor, steps, rewards) {
  return steps.every((step) => {
    if (step.kind === "create") return canCreateReward(actor, step, rewards);
    if (!validStep(step)) return false;
    const target = step.kind === "actor" ? actor : actor.items.get(step.itemId);
    if (!target) return false;
    if (step.kind === "item" && step.after === 0) return target.canUserModify(game.user, "delete");
    const source = target.toObject();
    const read = step.kind === "item" ? storedItemBalance : storedBalance;
    const changes = {
      [step.path]:
        step.kind === "item" ? itemWriteAmount(source, step.path, step.after) : step.after,
    };
    if (!target.canUserModify(game.user, "update", changes)) return false;
    try {
      const diff = target.updateSource(changes, { dryRun: true });
      // A later reward can restore the field's current value after the charge.
      return (
        (read(diff, step.path, step.precision) ?? read(source, step.path, step.precision)) ===
        step.after
      );
    } catch {
      return false;
    }
  });
}

export async function applyPaymentStep(actor, step, rewards) {
  if (step.kind === "create") {
    return (
      (await createReward(actor, step, rewards)) &&
      resourceBalance(step, paymentState(actor)) === step.after
    );
  }
  if (!validStep(step)) return false;
  const changes = { [step.path]: step.after };
  if (step.kind === "actor") {
    const updated = await actor.update(changes);
    return Boolean(
      updated && storedBalance(updated.toObject(), step.path, step.precision) === step.after,
    );
  }
  const item = actor.items.get(step.itemId);
  if (!item) return false;
  const changed = step.after
    ? await actor.updateEmbeddedDocuments("Item", [
        { _id: step.itemId, [step.path]: itemWriteAmount(item.toObject(), step.path, step.after) },
      ])
    : await actor.deleteEmbeddedDocuments("Item", [step.itemId]);
  return (
    changed?.some((item) => item.id === step.itemId) &&
    resourceBalance(step, paymentState(actor)) === step.after
  );
}
