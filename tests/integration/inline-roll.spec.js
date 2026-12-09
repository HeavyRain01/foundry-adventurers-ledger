import { selectEntry } from "./helpers/catalog-choice.js";
import {
  addNamedEntry,
  addParameter,
  addServiceCurrency,
  openCatalog,
  serviceDescription,
} from "./helpers/catalog.js";
import { openComposePane } from "./helpers/compose-pane.js";
import { seedActor } from "./helpers/invoice.js";
import { openManager } from "./helpers/manager.js";
import { chooseRecipient } from "./helpers/recipients.js";
import { catalogRecord } from "./helpers/service-list.js";
import { expect, test } from "./helpers/world.js";

async function rollService(gm, formula) {
  const seed = await seedActor(gm);
  await catalogRecord(gm, {
    kind: "service",
    name: "Dice supper",
    parameters: [{ name: "meal", type: "inlineRoll", formula }],
    terms: {
      source: { type: "text", text: "Meal {{meal}} costs {{meal}}." },
      price: [{ tender: '["actor","system.currency.gp",null,null]', parameter: "meal" }],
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

test("A GM saves an inline formula and reviews the price before any roll", async ({
  world,
}, info) => {
  const { gm } = world;
  const seed = await seedActor(gm);
  const manager = await openCatalog(gm);
  await addNamedEntry(manager, "Service", "Market lunch", async (form) => {
    await addParameter(form, "cost", "inlineRoll");
    await form.getByLabel("Formula at delivery").fill("1d6 + 2");
    await serviceDescription(form).fill("Today's price is {{cost}}.");
    await addServiceCurrency(form, "gp", "@cost");
    await form
      .locator(".invoices-service-input")
      .screenshot({ path: info.outputPath("inline-input.png") });
  });
  const pane = await openComposePane(gm);
  await pane.getByRole("radio", { name: "Service quote" }).check();
  await selectEntry(pane, "Service", /^Market lunch/);
  await chooseRecipient(pane, seed.actorId, seed.payerId);
  await pane.getByRole("button", { name: "Review transaction" }).click();
  const review = gm.getByRole("dialog", { name: "Review transaction" });
  await expect(review).toContainText("1d6 + 2");
  await expect(review).toContainText("@cost");
  expect(await snapshots(gm)).toHaveLength(0);
});

test("A recipient gets the same inline roll in both description tokens and the price", async ({
  world,
}) => {
  const pane = await rollService(world.gm, "1d6");
  await pane.getByRole("button", { name: "Just send" }).click();
  await expect.poll(() => snapshots(world.gm)).toHaveLength(1);
  const [invoice] = await snapshots(world.gm);
  const value = invoice.catalog.rolls.meal;
  expect(value).toBeGreaterThanOrEqual(1);
  expect(value).toBeLessThanOrEqual(6);
  expect(invoice.description).toBe("Meal " + value + " costs " + value + ".");
  expect(invoice.lines[0].amount).toBe(value);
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
  expect(invoice.description).toBe("Meal 3 costs 3.");
});
