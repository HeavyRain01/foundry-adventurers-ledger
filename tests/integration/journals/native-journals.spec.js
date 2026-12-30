import { seedActor } from "../helpers/invoice.js";
import { expect, test } from "../helpers/world.js";

function incomingSnapshot({ actorId, payerId }) {
  return {
    version: 8,
    title: "Guild dues",
    description: "Pay at sunset",
    actorName: "Cora",
    actorId,
    recipientId: payerId,
    recipientName: "Payer",
    lines: [{ kind: "actor", label: "Gold", path: "system.currency.gp", amount: 5 }],
    image: "icons/svg/coins.svg",
    rewards: [{ kind: "actor", label: "Silver", path: "system.currency.sp", amount: 2 }],
  };
}

async function legacy(snapshot) {
  const { actorId } = snapshot;
  const root = "/modules/adventurers-ledger/scripts/infrastructure/persistence/";
  const { loadBrowserKey } = await import(root + "browser-key.js");
  const { sealRecord } = await import(root + "sealed-record.js");
  const { publicKey } = await loadBrowserKey(game.world.id + ":" + game.user.id);
  const record = {
    snapshot,
    status: "paid",
    history: {
      version: 1,
      events: [{ timestamp: Date.now(), type: "created", actorId, userId: game.user.id }],
    },
    contributions: [{ amounts: [2] }, { amounts: [3] }],
  };
  const entries = [];
  for (const name of ["First", "Second"]) {
    const invoice = await sealRecord(record, [publicKey]);
    const doc = await foundry.documents.JournalEntry.create({
      name,
      ownership: { default: 0 },
      flags: { "adventurers-ledger": { invoice } },
    });
    entries.push(doc.id);
  }
  return { entries, record };
}

async function checkSidebar(page, id) {
  await page.evaluate(async (id) => {
    await ui.sidebar.changeTab("journal", "primary");
    const link = ui.journal.element.querySelector(
      `[data-entry-id="${id}"] [data-action="activateEntry"]`,
    );
    link.click();
  }, id);
  await expect(
    page.locator('[data-manager-panel="history"]:visible .invoices-history-record'),
  ).toContainText("Guild dues");
}

async function interrupt() {
  let count = 0;
  Hooks.on("preUpdateJournalEntry", (doc, change, options) => {
    if (options.ledgerMigration && ++count === 2) {
      const bar = document.querySelector("#notifications .progress");
      window.migrationProgress = bar?.querySelector(".pct").textContent;
      return false;
    }
  });
}

async function migrateWithRetry(gm) {
  await gm.reload();
  const dialog = gm.getByRole("dialog").filter({ hasText: "You need to migrate your data" });
  const complete = gm.getByText("Adventurer’s Ledger data migration complete.", { exact: true });
  await expect(dialog.locator("li")).toHaveText(["Transactions (2)"]);
  await gm.getByRole("button", { name: "Later", exact: true }).click();
  await expect.poll(() => nativeCount(gm)).toBe(0);
  await gm.reload();
  await gm.waitForFunction(() => game.ready);
  await gm.evaluate(interrupt);
  await gm.getByRole("button", { name: "Migrate", exact: true }).click();
  await expect(gm.getByRole("button", { name: "Retry", exact: true })).toBeVisible();
  expect(await gm.evaluate(() => window.migrationProgress)).toBe("33%");
  await expect(gm.locator("#notifications .progress")).toHaveCount(0);
  await expect(complete).toHaveCount(0);
  expect(await nativeCount(gm)).toBe(1);
  await gm.getByRole("button", { name: "Retry", exact: true }).click();
  await expect(dialog.locator("li")).toHaveText(["Transactions (1)"]);
  await gm.getByRole("button", { name: "Migrate", exact: true }).click();
  await expect(complete).toBeVisible();
  await expect.poll(() => nativeCount(gm)).toBe(2);
}

test("encrypted transactions migrate once, survive interruption and open for GM and recipient", async ({
  world,
}) => {
  const { gm, open } = world;
  const seed = await seedActor(gm, { shared: true });
  const { entries, record } = await gm.evaluate(legacy, incomingSnapshot(seed));
  await migrateWithRetry(gm);
  await verifyRecords(gm, entries, record, seed);
  await gm.reload();
  await gm.waitForFunction(() => game.ready);
  await checkSidebar(gm, entries[0]);
  await checkSidebar(await open("Payer"), entries[0]);
  await expect(gm.getByRole("button", { name: "Migrate", exact: true })).toHaveCount(0);
  await verifyRecords(gm, entries, record, seed);
});

function nativeCount(gm) {
  return gm.evaluate(
    () => game.journal.filter((doc) => doc.getFlag("adventurers-ledger", "invoice")?.record).length,
  );
}

async function verifyRecords(gm, entries, record, seed) {
  const actual = await gm.evaluate(
    (ids) =>
      ids.map((id) => {
        const doc = game.journal.get(id);
        return {
          name: doc.name,
          ownership: doc.toObject().ownership,
          record: doc.getFlag("adventurers-ledger", "invoice").record,
          pages: doc.pages.map((page) => (page.type === "text" ? page.text.content : page.src)),
        };
      }),
    entries,
  );
  for (const item of actual) {
    expect(item.record).toEqual(record);
    expect(item.name).toBe("Guild dues");
    expect(item.ownership).toEqual({ default: 0, [seed.payerId]: 2 });
    expect(item.pages).toEqual(
      expect.arrayContaining([expect.stringContaining("Pay at sunset"), "icons/svg/coins.svg"]),
    );
    expect(item.pages).toHaveLength(2);
  }
}

async function legacyGroups(snapshot) {
  const root = "/modules/adventurers-ledger/scripts/infrastructure/persistence/";
  const { loadBrowserKey } = await import(root + "browser-key.js");
  const { sealRecord } = await import(root + "sealed-record.js");
  const scope = game.world.id + ":" + game.user.id;
  const { publicKey } = await loadBrowserKey(scope);
  const wrong = await loadBrowserKey(scope + ":unrelated-profile");
  const group = {
    version: 2,
    name: "Club",
    quote: snapshot,
    recipients: [{ actorId: snapshot.actorId, recipientId: snapshot.recipientId }],
  };
  const rows = [];
  for (const flag of ["invoiceSeries", "invoiceBatch"]) {
    const sealed = await sealRecord(group, [flag === "invoiceBatch" ? wrong.publicKey : publicKey]);
    const entry = await foundry.documents.JournalEntry.create({
      name: "Legacy group",
      ownership: { default: 0 },
      flags: { "adventurers-ledger": { [flag]: sealed } },
    });
    rows.push({ flag, id: entry.id });
  }
  return { rows, group, repair: await sealRecord(group, [publicKey]) };
}

test("a missing legacy key blocks the entire scan before any schedule or batch is written", async ({
  world,
}) => {
  const { gm } = world;
  const seed = await seedActor(gm);
  const { rows, group, repair } = await gm.evaluate(legacyGroups, incomingSnapshot(seed));
  await gm.reload();
  await expect(gm.getByRole("button", { name: "Retry", exact: true })).toBeVisible();
  expect(await readGroups(gm, rows)).toEqual([null, null]);
  await gm.evaluate(
    ({ id, repair }) => game.journal.get(id).setFlag("adventurers-ledger", "invoiceBatch", repair),
    { id: rows[1].id, repair },
  );
  await gm.getByRole("button", { name: "Retry", exact: true }).click();
  const dialog = gm.getByRole("dialog").filter({ hasText: "You need to migrate your data" });
  await expect(dialog.locator("li")).toHaveText(["Schedules (1)", "Transaction Batches (1)"]);
  await gm.getByRole("button", { name: "Migrate", exact: true }).click();
  await expect.poll(() => readGroups(gm, rows)).toEqual([group, group]);
});

function readGroups(gm, rows) {
  return gm.evaluate(
    (entries) =>
      entries.map(({ id, flag }) => {
        const doc = game.journal.get(id);
        const raw = doc.getFlag("adventurers-ledger", flag);
        if (!raw?.record) return null;
        if (Object.keys(doc.ownership).length !== 1 || doc.ownership.default !== 0)
          throw Error("Unexpected ownership");
        return raw.record;
      }),
    rows,
  );
}
