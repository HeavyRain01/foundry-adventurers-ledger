import { addNamedEntry, selectEntry } from "./helpers/catalog.js";
import { captureUI } from "./helpers/evidence.js";
import { seedActor } from "./helpers/invoice.js";
import { readInvoices } from "./helpers/issuance.js";
import { openManager } from "./helpers/manager.js";
import { dndBalances, dropPriceItem, invoicePopup, seedDndItems } from "./helpers/payment.js";
import { fillRewards } from "./helpers/rewards.js";
import { expect, test } from "./helpers/world.js";

const description = "Observatory admission";

async function createService(gm) {
  const manager = await openManager(gm);
  await manager.getByRole("button", { name: "Catalog", exact: true }).click();
  await addNamedEntry(manager, "Service", "Admission", async (editor) => {
    await editor.getByLabel("Static description").fill(description);
    await editor.getByLabel("gp", { exact: true }).fill("4");
    await fillRewards(editor, [["sp", 1]]);
  });
  await manager.getByRole("button", { name: "Places", exact: true }).click();
  await addNamedEntry(manager, "Place", "Observatory");
  await addNamedEntry(
    manager,
    "Place attachment",
    "Admission at the observatory",
    async (editor) => {
      await selectEntry(editor, "Service", /^Admission /);
      await selectEntry(editor, "Place", /^Observatory /);
      await editor.getByLabel("gp", { exact: true }).fill("6");
      await fillRewards(editor, [["sp", 3]]);
    },
  );
  return manager;
}

async function composeService(gm, mode) {
  const first = await seedActor(gm);
  const second = await seedActor(gm, { shared: true });
  const { source } = await seedDndItems(gm, first.actorId);
  const manager = await createService(gm);
  await manager.getByRole("button", { name: mode, exact: true }).click();
  const section = manager.locator("[data-manager-panel]:visible");
  await section.getByRole("button", { name: "Use a catalog service" }).click();
  const panel = section.locator("[data-issuance-service]");
  await panel.getByRole("combobox", { name: "Actor", exact: true }).selectOption(first.actorId);
  await selectEntry(panel, "Service", /^Admission /);
  await selectEntry(panel, "Place", /^Observatory /);
  await dropPriceItem(panel, source);
  await expect(panel.getByLabel("Amount")).toHaveValue("1");
  await panel.getByRole("button", { name: "Preview quote" }).click();
  await expect(panel.getByText("Cora is being charged 6 gp, 1 Guild Voucher.")).toBeVisible();
  await expect(panel.getByText("Cora receives 3 sp when all charges are paid.")).toBeVisible();
  await panel.getByLabel("Cora · Bystander").check();
  return { panel, section, first, second };
}

function expectServiceQuotes(invoices, { first, second }) {
  expect(invoices.map(({ snapshot }) => snapshot.actorId).sort()).toEqual(
    [first.actorId, second.actorId].sort(),
  );
  for (const { snapshot } of invoices) {
    expect(snapshot).toMatchObject({
      description,
      catalog: { service: { name: "Admission" }, place: { name: "Observatory" } },
      lines: [
        { amount: 6, label: "gp" },
        { amount: 1, label: "Guild Voucher" },
      ],
      rewards: [{ amount: 3, label: "sp" }],
    });
  }
}

test("INV-R03 a scheduled service quote can reach multiple recipients and replay after reload", async ({
  world,
}, info) => {
  const { gm } = world;
  const draft = await composeService(gm, "Recurring transactions");
  await draft.panel.getByLabel("Series name").fill("Observatory membership");
  await draft.panel.getByLabel("Repeat every N days").fill("7");
  await captureUI(gm, info, "scheduled-service-quote");
  await draft.panel.getByRole("button", { name: "Create series" }).click();
  await expect(draft.section.getByText("Every 7 days · 2 recipient pairs")).toBeVisible();
  const [series] = await gm.evaluate(() => game.modules.get("adventurers-ledger").api.listSeries());
  expect(series.recipients).toHaveLength(2);
  const issue = () =>
    gm.evaluate(
      (seriesId) => game.modules.get("adventurers-ledger").api.issueOccurrence(seriesId, "week:1"),
      series.id,
    );
  const issued = await issue();
  expect(issued.created).toBe(true);
  expect(issued.invoiceIds).toHaveLength(2);
  expectServiceQuotes(await readInvoices(gm), draft);
  await gm.reload();
  await gm.waitForFunction(() => game.ready);
  expect(await issue()).toEqual({ ...issued, created: false });
});

test("INV-B03 a mass service quote is issued even when one recipient has no matching item", async ({
  world,
}, info) => {
  const { gm, open } = world;
  const bystander = await open("Bystander");
  const payer = await open("Payer");
  const draft = await composeService(gm, "Mass transactions");
  await draft.panel.getByLabel("Batch name").fill("Observatory visits");
  await captureUI(gm, info, "batch-service-quote");
  await draft.panel.getByRole("button", { name: "Send batch" }).click();
  await expect(
    gm.getByRole("dialog", { name: "Batch tracking · Observatory visits" }),
  ).toBeVisible();
  expectServiceQuotes(await readInvoices(gm), draft);
  for (const recipient of [bystander, payer]) {
    await invoicePopup(recipient, description)
      .getByRole("button", { name: "Pay full balance" })
      .click();
  }
  await expect
    .poll(async () => (await readInvoices(gm)).map(({ status }) => status).sort())
    .toEqual(["insufficient", "paid"]);
  const [invoice] = await readInvoices(bystander);
  expect(invoice.snapshot.actorId).toBe(draft.second.actorId);
  expect(await dndBalances(gm, draft.first.actorId)).toMatchObject({ gp: 14, sp: 9 });
  expect(await dndBalances(gm, draft.second.actorId)).toMatchObject({ gp: 20, sp: 0 });
});
