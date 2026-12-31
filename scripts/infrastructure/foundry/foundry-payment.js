import { currencySystem } from "../systems/currencies/currency-system.js";
import { amountUnits } from "../../core/amount.js";
import { MODULE_ID } from "../../core/identity.js";
import { canCreateReward, createReward, REWARD_FLAG } from "./foundry-rewards.js";
import { currencyPathParts } from "../../domains/currencies/tenders/currency-paths-core.js";
import {
  actorWriteAmount,
  itemWriteAmount,
  storedBalance,
  storedItemBalance,
} from "../../domains/currencies/wallets/balances-core.js";
import { resourceBalance } from "../../domains/transactions/settlement/payment-core.js";
import {
  isItemSource,
  normalizeTender,
  TENDER_MATCH,
} from "../../domains/currencies/tenders/tender-core.js";

const QUANTITY = "system.quantity";

function itemSources(item, source) {
  return [
    item.getFlag("core", "sourceId"),
    source._stats?.compendiumSource,
    source._stats?.duplicateSource,
  ].filter((sourceId) => sourceId != null);
}

function inventoryItem(item, system) {
  const source = system.itemSource(item);

  return {
    id: item.id,
    name: item.name,
    source,
    sourceId: itemSources(item, source)[0],
    coin: system.itemCoin(item),
    retainedPath: system.retainedPath(item),
    quantityPath: Object.hasOwn(source.system ?? {}, "quantity") ? QUANTITY : null,
    containerId: source.system?.containerId ?? source.system?.container,
  };
}

export function actorWallet(actorId) {
  return paymentState(game.actors.get(actorId));
}

export function paymentState(actor) {
  const system = currencySystem();
  const inventory = Array.from(actor.items, (item) => inventoryItem(item, system));
  const containers = new Set(inventory.map((item) => item.containerId));

  for (const item of inventory) item.hasContents = containers.has(item.id);

  const actorSource = system.actorSource(actor);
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
    balancePrecision: (path) =>
      system.currency({ kind: "actor", path }).fractional === false ? 0 : 2,
  };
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

export async function itemTender(uuid) {
  const item = await foundry.utils.fromUuid(uuid).catch(() => null);

  if (!(item instanceof foundry.documents.Item) || !item.visible) return null;

  const source = item.toObject();
  const sourceId = [...itemSources(item, source), item.uuid].find(isItemSource);
  const tender = normalizeTender({
    kind: "item",
    label: item.name,
    path: Object.hasOwn(source.system ?? {}, "quantity") ? QUANTITY : null,
    match: { type: TENDER_MATCH.SOURCE, value: sourceId },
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
    if (step.kind === "item" && !step.keepEmpty && step.after === 0)
      return target.canUserModify(game.user, "delete");

    const source = target.toObject();
    const read = step.kind === "item" ? storedItemBalance : storedBalance;
    const write = step.kind === "item" ? itemWriteAmount : actorWriteAmount;
    const changes = { [step.path]: write(source, step.path, step.after) };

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
  if (step.kind === "actor") {
    const amount = actorWriteAmount(actor.toObject(), step.path, step.after);
    const updated = await actor.update({ [step.path]: amount });

    return Boolean(
      updated && storedBalance(updated.toObject(), step.path, step.precision) === step.after,
    );
  }

  return applyItemStep(actor, step);
}

async function applyItemStep(actor, step) {
  const item = actor.items.get(step.itemId);

  if (!item) return false;

  const changed =
    step.after || step.keepEmpty
      ? await actor.updateEmbeddedDocuments("Item", [
          {
            _id: step.itemId,
            [step.path]: itemWriteAmount(item.toObject(), step.path, step.after),
          },
        ])
      : await actor.deleteEmbeddedDocuments("Item", [step.itemId]);

  return (
    changed?.some((item) => item.id === step.itemId) &&
    resourceBalance(step, paymentState(actor)) === step.after
  );
}
