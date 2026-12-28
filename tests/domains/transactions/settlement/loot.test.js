import assert from "node:assert/strict";
import { test } from "node:test";
import { lootSelection } from "../../../../scripts/core/loot.js";
import { resolveRewards } from "../../../../scripts/infrastructure/foundry/foundry-rewards.js";
import { createInvoiceService } from "../../../../scripts/domains/transactions/invoices/invoice-service.js";
import { issueOnce } from "../../../../scripts/domains/transactions/issuance/issuance-delivery-service.js";
import { resolveInvoiceLoot } from "../../../../scripts/domains/transactions/settlement/loot-service.js";

const table = { lootTableUuid: "RollTable.treasure", amount: 2 };
const gold = { kind: "actor", path: "system.gold", label: "Gold" };
const item = (sourceId, amount) => ({ kind: "item", documentType: "Item", sourceId, amount });

test("preview preserves ordinary and secret lines and never rolls a table", async (context) => {
  globalThis.game = { user: { isGM: true } };
  context.after(() => delete globalThis.game);

  const service = createInvoiceService({
    isGM: () => true,
    actor: () => ({ id: "actor" }),
    user: () => ({ id: "recipient" }),
    owns: () => true,
    tenders: () => new Map([["gold", gold]]),
    resolveRewards,
  });
  const rewardSelections = [
    { tenderId: "gold", amount: 1 },
    { tenderId: "gold", amount: 3, secret: true },
    { ...table, secret: false },
  ];
  const { snapshot } = await service.preview({ selections: [], rewardSelections });

  assert.deepEqual(snapshot.rewards, [
    { ...gold, amount: 1 },
    { ...gold, amount: 3, secret: true },
    { ...table, kind: "loot", secret: true },
  ]);
});

function deliveryRepository(saved, roll) {
  return {
    freshDocument: (id) => saved.get(id),
    read: (record) => record,
    isAuthority: () => true,
    withIssuanceLock: (scope, task) => task(),
    async save(quote, id) {
      const snapshot = await resolveInvoiceLoot(quote, roll, item);

      saved.set(id, { id, snapshot });

      return saved.get(id);
    },
  };
}

test("each delivery rolls independently and retry reuses the saved Item", async () => {
  const saved = new Map();
  let rolls = 0;
  const roll = () => [{ documentUuid: "Item." + ++rolls }];
  const repository = deliveryRepository(saved, roll);
  const invoices = { refreshQuote: (snapshot) => ({ snapshot }) };
  const rewards = [lootSelection(table)];
  const group = { id: "batch" };
  const send = (recipientId) =>
    issueOnce(repository, invoices, { recipientId, rewards }, "batch", group, recipientId);
  const first = await send("Mira");
  const second = await send("Fen");

  assert.equal((await send("Mira")).created, false);
  assert.equal(rolls, 2);
  assert.equal(rewards[0].kind, "loot");
  for (const [index, delivery] of [first, second].entries()) {
    const snapshot = saved.get(delivery.invoiceId).snapshot;

    assert.deepEqual(snapshot.rewards, [
      {
        ...item("Item." + (index + 1), 2),
        secret: true,
        lootTableUuid: table.lootTableUuid,
        lootGroup: 0,
      },
    ]);
    assert.equal(await resolveInvoiceLoot(snapshot, roll, item), snapshot);
  }
  assert.equal(rolls, 2);
});

test("one roll grants every result, including repeats, grouped by source row", async () => {
  const rewards = [lootSelection(table), gold, lootSelection(table)];
  let rolls = 0;
  const roll = () => {
    rolls++;

    return ["Item.a", "Item.b", "Item.a"].map((documentUuid) => ({ documentUuid }));
  };
  const issued = await resolveInvoiceLoot({ rewards }, roll, item);

  assert.equal(rolls, 2);
  assert.deepEqual(
    issued.rewards.map((line) => line.lootGroup),
    [0, 0, 0, undefined, 2, 2, 2],
  );
  assert.deepEqual(
    issued.rewards.slice(0, 3).map((line) => line.sourceId),
    ["Item.a", "Item.b", "Item.a"],
  );
  assert.ok(issued.rewards.every((line) => line === gold || (line.secret && line.amount === 2)));
});

test("three single-item pulls grant three Items, including repeats", async () => {
  const rewards = [lootSelection({ ...table, pulls: 3, amount: 1 })];
  let calls = 0;
  const rolled = await resolveInvoiceLoot(
    { rewards },
    () => {
      calls++;

      return [{ documentUuid: "Item.sword" }];
    },
    item,
  );

  assert.equal(calls, 3);
  assert.equal(rolled.rewards.length, 3);
  assert.ok(rolled.rewards.every((line) => line.amount === 1 && line.lootGroup === 0));
});

test("three pulls grant every result at the requested quantity and retry never rerolls", async () => {
  const results = [["a"], ["b", "a"], ["c"]];
  let pulls = 0;
  const roll = () => results[pulls++].map((id) => ({ documentUuid: "Item." + id }));
  const saved = new Map();
  const repo = deliveryRepository(saved, roll);
  const quote = { recipientId: "Mira", rewards: [lootSelection({ ...table, pulls: 3 })] };
  const send = () =>
    issueOnce(
      repo,
      { refreshQuote: (snapshot) => ({ snapshot }) },
      quote,
      "batch",
      { id: "batch" },
      "Mira",
    );
  const { invoiceId } = await send();

  assert.equal((await send()).created, false);
  assert.equal(pulls, 3);

  const lines = saved.get(invoiceId).snapshot.rewards;

  assert.deepEqual(
    lines.map((line) => line.sourceId),
    ["Item.a", "Item.b", "Item.a", "Item.c"],
  );
  assert.ok(lines.every((line) => line.amount === 2 && line.secret && line.lootGroup === 0));
});

test("pulls respect reward capacity and a failed later pull cancels the entire grant", async () => {
  for (const pulls of [0, -1, 1.5, 25, "", null])
    assert.equal(lootSelection({ ...table, pulls }), null);

  const rewards = [lootSelection({ ...table, pulls: 2 })];

  for (const last of [[], [{ type: "text" }], Array(24).fill({ documentUuid: "Item.b" })]) {
    const results = [[{ documentUuid: "Item.a" }], last];

    assert.equal(await resolveInvoiceLoot({ rewards }, () => results.shift(), item), null);
  }
});

test("invalid sources, mixed results and unsupported Items fail the whole quote", async () => {
  assert.equal(lootSelection({ ...table, amount: 1.5 }), null);
  assert.equal(lootSelection({ ...table, uuid: "Item.sword" }), null);
  assert.equal(lootSelection({ ...table, lootTableUuid: "Item.sword" }), null);

  const result = { documentUuid: "Item.sword" };
  const quote = { rewards: [{ ...gold, amount: 1 }, lootSelection(table)] };

  for (const rows of [null, [], [result, { type: "text" }], Array(24).fill(result), [{}]])
    assert.equal(await resolveInvoiceLoot(quote, () => rows, item), null);
  for (const source of [null, { documentType: "ActiveEffect" }, item("Item.sword", 49)])
    assert.equal(
      await resolveInvoiceLoot(
        quote,
        () => [result],
        () => source,
      ),
      null,
    );
});
