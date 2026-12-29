const currency = { gp: 150, sp: 24, cp: 40, pp: 4 };
const series = {
  id: "guild",
  name: "Guild courier deliveries",
  schedule: {
    version: 1,
    days: 7,
    issued: "14 Harvest · 09:00",
    planned: "21 Harvest · 09:00",
  },
};

function deliveryTerms(sealId) {
  const names = ["Gold", "Silver", "Copper", "Guild crown"];
  const lines = Object.keys(currency).map((unit, index) => ({
    kind: "actor",
    path: "system.currency." + unit,
    label: names[index],
    amount: [5, 8, 12, 1][index],
  }));
  lines.push({
    kind: "item",
    label: "Courier Seal",
    amount: 5,
    path: "system.quantity",
    match: { type: "owned", value: sealId },
  });
  const rewards = lines.map((line, index) => ({ ...line, amount: [10, 25, 50, 1, 1][index] }));
  rewards.push({ kind: "item", label: "Sealed receipt", amount: 1 });
  return { lines, rewards };
}

function deliveryCatalog(journalId) {
  return {
    service: {
      id: "delivery",
      name: "Guild courier delivery",
      image: "icons/environment/settlement/house-farmland-small.webp",
    },
    place: { id: "hall", name: "Courier Guild Hall", journalId },
    variant: { id: "express", name: "Express delivery" },
    inputs: { Parcels: 2 },
  };
}

async function prepareActor({ actorId, payerId, currency }) {
  const actor = game.actors.get(actorId);
  await actor.update({ name: "Mira", "system.currency": currency });
  const [seal] = await actor.createEmbeddedDocuments("Item", [
    { name: "Courier Seal", type: "loot", system: { quantity: 2 } },
  ]);
  const journal = await foundry.documents.JournalEntry.create({
    name: "Courier Guild Hall",
    ownership: { [payerId]: 2 },
  });
  return { journalId: journal.id, sealId: seal.id };
}

async function issueDelivery(snapshot) {
  const { createVault } = await import(
    "/modules/adventurers-ledger/scripts/infrastructure/persistence/invoice-vault.js"
  );
  const { saveInvoice } = await import(
    "/modules/adventurers-ledger/scripts/infrastructure/persistence/foundry-invoices.js"
  );
  await saveInvoice("Issued delivery", await createVault().encode({ snapshot, status: "pending" }));
}

export async function seedIssuedDelivery(gm, { actorId, payerId }) {
  const { journalId, sealId } = await gm.evaluate(prepareActor, { actorId, payerId, currency });
  const snapshot = {
    version: 7,
    actorId,
    recipientId: payerId,
    actorName: "Mira",
    recipientName: "Payer",
    description: "Deliver two parcels.",
    catalog: deliveryCatalog(journalId),
    series,
    ...deliveryTerms(sealId),
    rewardRelease: "onFulfillment",
  };
  await gm.evaluate(issueDelivery, snapshot);
  return journalId;
}

export async function seedScheduledReward(gm, { actorId, payerId }) {
  await gm.evaluate(issueDelivery, {
    version: 7,
    actorId,
    recipientId: payerId,
    actorName: "Cora",
    recipientName: "Payer",
    title: "Courier commendation",
    description: "Reward for the completed guild route.",
    scheduledTime: "14 Harvest",
    lines: [],
    rewards: [{ kind: "actor", path: "system.currency.gp", label: "Gold", amount: 10 }],
    rewardRelease: "onFulfillment",
  });
}
