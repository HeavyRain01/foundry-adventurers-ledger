import { sendAndOpen } from "./helpers/review.js";
import { selectPlaceService } from "./helpers/place-switch.js";
import {
  addServiceCurrency,
  addNamedEntry,
  selectEntry,
  saveEntry,
  serviceDescription,
} from "./helpers/catalog.js";
import { captureUI } from "./helpers/evidence.js";
import { history, incoming, seedActor } from "./helpers/invoice.js";
import { readInvoices } from "./helpers/issuance.js";
import { openManager } from "./helpers/manager.js";
import { dndBalances, dropPriceItem, invoicePopup, seedDndItems } from "./helpers/payment.js";
import { chooseRecipient } from "./helpers/recipients.js";
import { fillRewards } from "./helpers/rewards.js";
import { expect, test } from "./helpers/world.js";

const description = "Observatory admission";

async function createService(gm) {
  const manager = await openManager(gm);
  await manager.getByRole("button", { name: "Services", exact: true }).click();
  await addNamedEntry(manager, "Service", "Admission", async (editor) => {
    await serviceDescription(editor).fill(description);
    await addServiceCurrency(editor, "gp", "4");
    await fillRewards(editor, [["sp", 1]]);
  });
  await manager.getByRole("button", { name: "Places", exact: true }).click();
  await addNamedEntry(manager, "Place", "Observatory");
  await manager.getByRole("button", { name: /^Observatory \(/ }).click();
  await manager.getByRole("button", { name: "Edit Observatory" }).click();
  const form = manager.getByRole("form", { name: "Edit Place" });
  await selectPlaceService(form, "Admission");
  await form.getByRole("button", { name: "Edit Admission" }).click();
  await form.page().locator(".invoices-draft-dialog [value=save]").click();
  const editor = form.locator(".invoices-variation-editor");
  await editor.getByRole("combobox", { name: "Price", exact: true }).selectOption("custom");
  await addServiceCurrency(editor, "gp", "6");
  await editor.getByRole("combobox", { name: "Rewards", exact: true }).selectOption("custom");
  await fillRewards(editor, [["sp", 3]]);
  await editor.getByRole("button", { name: "Save changes" }).click();
  await saveEntry(form);
  return manager;
}

async function composeService(gm) {
  const first = await seedActor(gm);
  const second = await seedActor(gm, { shared: true });
  const { source } = await seedDndItems(gm, first.actorId);
  const manager = await createService(gm);
  await manager.getByRole("button", { name: "Compose", exact: true }).first().click();
  const section = manager.locator("[data-manager-panel=compose]");
  await section.getByRole("radio", { name: "Service quote" }).check();
  const panel = section.locator("[data-service-composer]");
  await chooseRecipient(panel, first.actorId, first.payerId);
  await selectEntry(panel, "Service", /^Admission /);
  await selectEntry(panel, "Place", /^Observatory /);
  await dropPriceItem(panel, source);
  await panel.getByLabel("Cora · Bystander").check();
  return { panel, section, first, second };
}

async function groupedOccurrence(page, expected) {
  if (expected === 1) await expect(incoming(page)).toContainText("Observatory admission");
  const panel = await history(page);
  const types = panel.locator("[name=type]");
  if (expected === 1) {
    await types.selectOption("recurring");
    await expect(panel.locator("[data-history-open]")).toHaveCount(1);
    await panel.locator("[data-history-open]").click();
    await expect(panel.getByText("Mass · Recurring")).toHaveCount(0);
    return;
  }
  for (const type of ["mass", "recurring"]) {
    await types.selectOption(type);
    await expect(panel.locator(".invoices-history-record-card")).toHaveCount(1);
    await expect(panel.getByText("Mass · Recurring")).toBeVisible();
  }
  await panel.locator(".invoices-history-record-card__title").click();
  await expect(panel.locator("[data-history-open]")).toHaveCount(expected);
}

async function individualBatch(page) {
  const panel = await history(page);
  await expect(panel.locator("[data-history-open]")).toHaveCount(1);
  await expect(panel.locator("[data-history-toggle]")).toHaveCount(0);
  await panel.locator("[data-history-open]").click();
  await expect(panel.locator(".invoices-history-record")).toBeVisible();
  await expect(panel).toContainText("Observatory visits");
  await expect(panel.locator("[data-history-retry]")).toHaveCount(0);
}

function expectServiceQuotes(invoices, { first, second }) {
  expect(invoices.map(({ snapshot }) => snapshot.actorId).sort()).toEqual(
    [first.actorId, second.actorId].sort(),
  );
  for (const { snapshot } of invoices) {
    expect(snapshot).toMatchObject({
      description: `<p>${description}</p>`,
      descriptionFormat: "html",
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
  const draft = await composeService(gm);
  await draft.section.getByRole("radio", { name: "Recurring", exact: true }).check();
  await draft.section.getByRole("radio", { name: "Weekly", exact: true }).check();
  await captureUI(gm, info, "scheduled-service-quote");
  await draft.panel.getByRole("button", { name: "Review transaction" }).click();
  await sendAndOpen(gm.locator(".invoices-review-page:visible"), "Schedule delivery");
  await expect
    .poll(() => gm.evaluate(() => game.modules.get("adventurers-ledger").api.listSeries()))
    .toHaveLength(1);
  const [series] = await gm.evaluate(() => game.modules.get("adventurers-ledger").api.listSeries());
  expect(series.recipients).toHaveLength(2);
  const advance = () =>
    gm.evaluate(
      (due) => game.time.advance(Math.max(0, due - game.time.worldTime)),
      series.timer.due,
    );
  await advance();
  await expect.poll(() => readInvoices(gm)).toHaveLength(2);
  expectServiceQuotes(await readInvoices(gm), draft);
  await gm.reload();
  await gm.waitForFunction(() => game.ready);
  await advance();
  expect(await readInvoices(gm)).toHaveLength(2);
  await groupedOccurrence(gm, 2);
  await groupedOccurrence(await world.open("Payer"), 1);
});

test("INV-B03 a mass service quote is issued even when one recipient has no matching item", async ({
  world,
}, info) => {
  const { gm, open } = world;
  const bystander = await open("Bystander");
  const payer = await open("Payer");
  const draft = await composeService(gm);
  await draft.panel.locator("[name=title]").fill("Observatory visits");
  await captureUI(gm, info, "batch-service-quote");
  await draft.panel.getByRole("button", { name: "Review transaction" }).click();
  await sendAndOpen(gm.locator(".invoices-review-page:visible"), "Send to 2 recipients");
  await expect.poll(() => readInvoices(gm)).toHaveLength(2);
  expectServiceQuotes(await readInvoices(gm), draft);
  await expect(
    invoicePopup(bystander, description).getByRole("button", { name: "Pay full balance" }),
  ).toBeDisabled();
  await invoicePopup(payer, description).getByRole("button", { name: "Pay full balance" }).click();
  await expect
    .poll(async () => (await readInvoices(gm)).map(({ status }) => status).sort())
    .toEqual(["paid", "pending"]);
  const [invoice] = await readInvoices(bystander);
  expect(invoice.snapshot.actorId).toBe(draft.second.actorId);
  expect(await dndBalances(gm, draft.first.actorId)).toMatchObject({ gp: 14, sp: 9 });
  expect(await dndBalances(gm, draft.second.actorId)).toMatchObject({ gp: 20, sp: 0 });
  await individualBatch(payer);
});
