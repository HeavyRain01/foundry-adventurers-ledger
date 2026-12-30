import { expect, test } from "../helpers/world.js";
import { history, seedActor, compose } from "../helpers/invoice.js";
import { readInvoices } from "../helpers/issuance.js";
import { chooseRecipient } from "../helpers/recipients.js";
import { catalogRecord } from "../helpers/service-list.js";
import { selectEntry } from "../helpers/catalog-choice.js";
import { openComposePane } from "../helpers/compose-pane.js";

async function openGroup(gm, payerId) {
  await expect.poll(() => readInvoices(gm)).toHaveLength(2);

  const panel = await history(gm);

  if (payerId) await panel.locator("select[name=recipientId]").selectOption(payerId);
  await panel.locator(".invoices-history-record-card__title").first().click();
  await expect(panel.locator("[data-copy-transaction]")).toBeVisible();

  return panel;
}

async function copyGroup(panel, count) {
  await panel.locator("[data-copy-transaction]").click();

  const form = panel.page().locator('[data-manager-panel="compose"]:visible');

  await expect(form.locator("[data-recipient-pair]:checked")).toHaveCount(count);
  await expect(form.getByRole("radio", { name: "Send now" })).toBeChecked();

  return form;
}

async function sendCustom(gm, seed) {
  const panel = await compose(gm, { ...seed, description: "Party meal", amount: 5 });

  await chooseRecipient(panel, seed.actorId, seed.bystanderId);
  await panel.getByRole("button", { name: "Review transaction" }).click();
  await gm.getByRole("button", { name: "Send to 2 recipients" }).click();
}

test("Copy a filtered group with both recipients and the per-recipient price", async ({
  world: { gm },
}) => {
  const seed = await seedActor(gm, { shared: true });

  await sendCustom(gm, seed);

  const panel = await openGroup(gm, seed.payerId);
  const form = await copyGroup(panel, 2);

  await expect(form.locator("[name=title]")).toHaveValue("Party meal");
  await expect(form.locator("[data-catalog-prices] [data-currency-label=gp]")).toHaveValue("5");
  await form.getByRole("button", { name: "Review transaction" }).click();
  await expect(gm.getByRole("button", { name: "Send to 2 recipients" })).toBeVisible();
  expect(await readInvoices(gm)).toHaveLength(2);
});

test("Copy skips a former owner and warns the GM", async ({ world: { gm } }) => {
  const seed = await seedActor(gm, { shared: true });

  await sendCustom(gm, seed);
  await expect.poll(() => readInvoices(gm)).toHaveLength(2);
  await gm.evaluate(async ({ actorId, bystanderId }) => {
    await game.actors.get(actorId).update({ ["ownership." + bystanderId]: 0 });
  }, seed);

  const form = await copyGroup(await openGroup(gm), 1);

  await expect(form.locator("[data-recipient-pair]:checked")).toHaveAttribute(
    "data-recipient-id",
    seed.payerId,
  );
  await expect(gm.locator("#notifications")).toContainText("Unavailable recipients skipped: 1");
});

async function sendRolls(gm) {
  const seed = await seedActor(gm, { shared: true });
  const serviceId = await catalogRecord(gm, {
    kind: "service",
    name: "Dice supper",
    parameters: [{ name: "meal", type: "inlineRoll", formula: "1d6 + 2" }],
    terms: {
      source: { type: "text", text: "Meal {{meal}}." },
      price: [{ tender: '["actor","system.currency.gp",null,null]', parameter: "meal" }],
      rewards: [{ tenderId: '["actor","system.currency.sp",null,null]', parameter: "meal" }],
    },
  });
  const form = await openComposePane(gm);

  await form.getByRole("radio", { name: "Service quote" }).check();
  await selectEntry(form, "Service", /^Dice supper/);
  await chooseRecipient(form, seed.actorId, seed.payerId);
  await chooseRecipient(form, seed.actorId, seed.bystanderId);
  await form.getByRole("button", { name: "Just send" }).click();
  await expect.poll(() => readInvoices(gm)).toHaveLength(2);
  await gm.evaluate(async (serviceId) => {
    await game.journal.get(serviceId).setFlag("adventurers-ledger", "catalogEntry", {
      parameters: [{ name: "meal", type: "inlineRoll", formula: "1d1 + 90" }],
    });
  }, serviceId);
}

test("A copied group rolls the historical formula separately at delivery", async ({
  world: { gm },
}) => {
  await sendRolls(gm);

  const form = await copyGroup(await openGroup(gm), 2);

  await expect(form.getByRole("radio", { name: "Service quote" })).toBeChecked();
  await form.getByRole("button", { name: "Review transaction" }).click();

  const review = gm.locator(".invoices-review-page:visible");

  await expect(review.locator("[data-roll-formula]").first()).toHaveText("1d6 + 2");
  await review.getByRole("button", { name: "Send to 2 recipients" }).click();
  await expect.poll(() => readInvoices(gm)).toHaveLength(4);

  const invoices = await readInvoices(gm);

  expect(new Set(invoices.map((row) => row.snapshot.batch.id)).size).toBe(2);
  for (const { snapshot } of invoices) {
    const value = snapshot.catalog.rolls.meal;

    expect(value).toBeLessThanOrEqual(8);
    expect(snapshot.lines[0].amount).toBe(value);
    expect(snapshot.rewards[0].amount).toBe(value);
    expect(snapshot.description).toBe("Meal " + value + ".");
  }
});
