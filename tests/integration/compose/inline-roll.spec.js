import { matchPaneWidth } from "../helpers/place-detail.js";
import { selectEntry } from "../helpers/catalog-choice.js";
import {
  addNamedEntry,
  addParameter,
  addServiceCurrency,
  openCatalog,
  serviceDescription,
} from "../helpers/catalog.js";
import { openComposePane } from "../helpers/compose-pane.js";
import { incoming, seedActor } from "../helpers/invoice.js";
import { openManager } from "../helpers/manager.js";
import { seedDndItems } from "../helpers/payment.js";
import { chooseRecipient } from "../helpers/recipients.js";
import { catalogRecord } from "../helpers/service-list.js";
import { expect, test } from "../helpers/world.js";

async function rollService(gm, formula, rewardOnly = false) {
  const seed = await seedActor(gm);
  await catalogRecord(gm, {
    kind: "service",
    name: "Dice supper",
    parameters: [{ name: "meal", type: "inlineRoll", formula }],
    terms: {
      source: { type: "text", text: "Meal {{meal}} costs {{meal}}." },
      rewards: [{ tenderId: '["actor","system.currency.sp",null,null]', parameter: "meal" }],
      price: rewardOnly
        ? []
        : [{ tender: '["actor","system.currency.gp",null,null]', parameter: "meal" }],
    },
  });
  const pane = await openComposePane(gm);
  await pane.getByRole("radio", { name: "Service quote" }).check();
  await selectEntry(pane, "Service", /^Dice supper/);
  await chooseRecipient(pane, seed.actorId, seed.payerId);
  return pane;
}

function snapshots(page) {
  return page.evaluate(async () =>
    (await game.modules.get("adventurers-ledger").api.listInvoices()).map(
      (invoice) => invoice.snapshot,
    ),
  );
}

async function verifyRollCards(review, info) {
  const charge = review.locator(".invoices-charge-indicator");
  const reward = review.locator(".invoices-reward-indicator");
  await expect(charge.locator("b")).toHaveText("gp");
  await expect(reward.locator("b")).toHaveText("sp");
  await expect(review.locator("[data-roll-formula]")).toHaveText(["1d6 + 2", "1d6 + 2"]);
  await expect(review.locator("[data-charge-ratio], [data-charge-status]")).toHaveCount(0);
  await expect(review).not.toContainText("@cost");
  await expect(review).toContainText("After all charges are paid.");
  for (const width of [594, 412]) {
    await matchPaneWidth(review, review.page(), width);
    await review.screenshot({ path: info.outputPath("roll-review-" + width + ".png") });
  }
}

async function chooseRollReward(form, info) {
  const silver = form.locator('[data-rewards] [data-currency-label="sp"]');
  await silver.fill("@co");
  const option = form.locator("[data-rewards] [data-option=cost]");
  await silver.press("ArrowDown");
  await expect(option).toContainText("Inline roll");
  await option.screenshot({ path: info.outputPath("reward-suggestion.png") });
  await silver.press("Enter");
  await expect(silver).toHaveValue("@cost");
}

test("A GM reviews a shared price and reward before rolling", async ({ world }, info) => {
  const { gm } = world;
  const seed = await seedActor(gm);
  const manager = await openCatalog(gm);
  await addNamedEntry(manager, "Service", "Market lunch", async (form) => {
    await addParameter(form, "cost", "inlineRoll");
    await form.getByLabel("Formula at delivery").fill("1d6 + 2");
    await serviceDescription(form).fill("Today's price is {{cost}}.");
    await addServiceCurrency(form, "gp", "@cost");
    await chooseRollReward(form, info);
    await form
      .locator(".invoices-service-input")
      .screenshot({ path: info.outputPath("inline-input.png") });
  });
  const pane = await openComposePane(gm);
  await pane.getByRole("radio", { name: "Service quote" }).check();
  await selectEntry(pane, "Service", /^Market lunch/);
  await chooseRecipient(pane, seed.actorId, seed.payerId);
  await pane.getByRole("button", { name: "Review transaction" }).click();
  const review = gm.locator(".invoices-review-page:visible");
  await expect(review).toContainText("1d6 + 2");
  await verifyRollCards(review, info);
  expect(await snapshots(gm)).toHaveLength(0);
});

test("A recipient gets the same inline roll in both description tokens and the price", async ({
  world,
}) => {
  const payer = await world.open("Payer");
  const pane = await rollService(world.gm, "1d6");
  await pane.locator("[data-player-alert] input[value=open]").check();
  await pane.getByRole("button", { name: "Just send" }).click();
  await expect.poll(() => snapshots(world.gm)).toHaveLength(1);
  const [invoice] = await snapshots(world.gm);
  const value = invoice.catalog.rolls.meal;
  expect(value).toBeGreaterThanOrEqual(1);
  expect(value).toBeLessThanOrEqual(6);
  expect(invoice.description).toBe("Meal " + value + " costs " + value + ".");
  expect(invoice.lines[0].amount).toBe(value);
  expect(invoice.rewards[0].amount).toBe(value);
  await incoming(payer).getByRole("button", { name: "Pay full balance" }).click();
  await expect
    .poll(() => world.gm.evaluate((id) => game.actors.get(id).system.currency.sp, invoice.actorId))
    .toBe(value);
});

test("A held zero remains private until the GM corrects it after reload", async ({
  world,
}, info) => {
  const { gm } = world;
  const pane = await rollService(gm, "1d1 - 1");
  await pane.getByRole("button", { name: "Just send" }).click();
  await expect(gm.locator("#notifications")).toContainText("Invoice held");
  expect(await snapshots(gm)).toHaveLength(0);
  await gm.reload();
  const ledger = await openManager(gm);
  await ledger.getByRole("button", { name: "History", exact: true }).click();
  const held = ledger.locator("[data-held-id]");
  await expect(held).toContainText("Rolled 0");
  await held.screenshot({ path: info.outputPath("held-invoice.png") });
  await held.getByRole("spinbutton").fill("3");
  await held.getByRole("button", { name: "Apply and deliver" }).click();
  await expect.poll(() => snapshots(gm)).toHaveLength(1);
  const [invoice] = await snapshots(gm);
  expect(invoice.catalog.rolls.meal).toBe(0);
  expect(invoice.lines[0].amount).toBe(3);
  expect(invoice.rewards[0].amount).toBe(3);
  expect(invoice.description).toBe("Meal 3 costs 3.");
});

test("An inline roll can be the only reward without a price", async ({ world }) => {
  const pane = await rollService(world.gm, "1d1 + 3", true);
  await pane.getByRole("button", { name: "Review transaction" }).click();
  const review = world.gm.locator(".invoices-review-page:visible");
  await expect(review.locator(".invoices-reward-indicator strong")).toHaveText("1d1 + 3");
  await expect(review).toContainText("Granted together when you accept.");
  await review.getByRole("button", { name: "Send to 1 recipient" }).click();
  await expect.poll(() => snapshots(world.gm)).toHaveLength(1);
  const [invoice] = await snapshots(world.gm);
  expect(invoice.lines).toEqual([]);
  expect(invoice.rewards[0].amount).toBe(4);
});

async function seedSealCurrency(gm, actorId) {
  const { source } = await seedDndItems(gm, actorId);
  await gm.evaluate(async (value) => {
    await game.settings.set("adventurers-ledger", "paymentCurrencies", {
      definitions: [
        { kind: "actor", path: "system.currency.gp", label: "gp" },
        {
          kind: "item",
          path: "system.quantity",
          label: "Guild seal",
          match: { type: "source", value },
        },
      ],
    });
  }, source);
  return JSON.stringify(["item", "system.quantity", "source", source]);
}

test("An item currency shows its formula alongside a fixed price", async ({ world }) => {
  const { gm } = world;
  const seed = await seedActor(gm);
  const key = await seedSealCurrency(gm, seed.actorId);
  await catalogRecord(gm, {
    kind: "service",
    name: "Seal exchange",
    parameters: [{ name: "seal", type: "inlineRoll", formula: "2d4" }],
    terms: {
      source: { type: "text", text: "Exchange seals." },
      price: [
        { tender: '["actor","system.currency.gp",null,null]', amount: 2 },
        { tender: key, parameter: "seal" },
      ],
      rewards: [{ tenderId: key, parameter: "seal" }],
    },
  });
  const pane = await openComposePane(gm);
  await pane.getByRole("radio", { name: "Service quote" }).check();
  await selectEntry(pane, "Service", /^Seal exchange/);
  await chooseRecipient(pane, seed.actorId, seed.payerId);
  await pane.getByRole("button", { name: "Review transaction" }).click();
  const review = gm.locator(".invoices-review-page:visible");
  await expect(review.locator("[data-charge-ratio]")).toHaveText("2/20");
  await expect(review.locator("[data-roll-formula]")).toHaveText(["2d4", "2d4"]);
  await expect(review.getByText("Guild seal", { exact: true })).toHaveCount(2);
});
