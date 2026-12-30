import { addParameter, openCatalog, saveEntry, selectEntry } from "../helpers/catalog.js";
import { openComposePane } from "../helpers/compose-pane.js";
import { incoming, seedActor } from "../helpers/invoice.js";
import { openManager } from "../helpers/manager.js";
import { selectPlaceService } from "../helpers/place-switch.js";
import { chooseRecipient } from "../helpers/recipients.js";
import { sendAndOpen, expectCharge, transactionReview } from "../helpers/review.js";
import { catalogRecord } from "../helpers/service-list.js";
import { expect, test } from "../helpers/world.js";

async function quote(gm, name, seed) {
  const pane = await openComposePane(gm);
  await pane.getByRole("radio", { name: "Service quote" }).check();
  await selectEntry(pane, "Service", name);
  await chooseRecipient(pane, seed.actorId, seed.payerId);
  return pane;
}

const invoices = (page) =>
  page.evaluate(async () =>
    (await game.modules.get("adventurers-ledger").api.listInvoices()).map((row) => row.snapshot),
  );
const timer = (gm) =>
  gm.evaluate(
    async () => (await game.modules.get("adventurers-ledger").api.listSeries())[0]?.timer,
  );
const advance = (gm, target) =>
  gm.evaluate((time) => game.time.advance(time - game.time.worldTime), target);

async function schedule(gm, seed) {
  await catalogRecord(gm, {
    kind: "service",
    name: "Shared fare",
    parameters: [
      { name: "travelers", type: "inlineRoll", formula: "1d1 - 1" },
      { name: "fare", type: "number" },
    ],
    terms: {
      source: { type: "text", text: "Travelers {{travelers}}" },
      price: [
        { tender: '["actor","system.currency.gp",null,null]', expression: "@fare / @travelers" },
      ],
      rewards: [
        { tenderId: '["actor","system.currency.sp",null,null]', expression: "2 * @travelers" },
      ],
    },
  });
  const pane = await quote(gm, /^Shared fare/, seed);
  await pane.getByLabel("fare", { exact: true }).fill("12");
  await pane.getByRole("radio", { name: "Schedule once" }).check();
  await pane.locator("[data-clock]").fill("12:15");
  await pane.getByRole("button", { name: "Review transaction" }).click();
  await sendAndOpen(gm.locator(".invoices-review-page:visible"), "Schedule delivery");
  await expect.poll(async () => (await timer(gm))?.due).toEqual(expect.any(Number));
  return (await timer(gm)).due;
}

async function correctAfterReload(gm) {
  await gm.reload();
  const ledger = await openManager(gm);
  await ledger.getByRole("button", { name: "History", exact: true }).click();
  const held = ledger.locator("[data-held-id]");
  await expect(held).toContainText("Rolled 0");
  // A nonzero divisor can still round the charge to zero whole coins.
  await held.getByRole("spinbutton").fill("30");
  await held.getByRole("button", { name: "Apply and deliver" }).click();
  await expect(held.getByRole("alert")).toContainText("Invoice held");
  expect(await invoices(gm)).toHaveLength(0);
  await held.getByRole("spinbutton").fill("3");
  await held.getByRole("button", { name: "Apply and deliver" }).click();
  await expect(held).toHaveCount(0);
}

test("Scheduled expressions hold a zero divisor and deliver once after GM correction", async ({
  world,
}) => {
  const { gm } = world;
  const seed = await seedActor(gm);
  const payer = await world.open("Payer");
  const due = await schedule(gm, seed);
  await advance(gm, due + 1);
  await expect(gm.locator("#notifications")).toContainText("Invoice held");
  await expect.poll(async () => (await timer(gm))?.due).toBeNull();
  expect(await invoices(gm)).toHaveLength(0);
  await expect(incoming(payer)).toHaveCount(0);
  await correctAfterReload(gm);
  await expect(incoming(payer)).toContainText("Travelers 3");
  await advance(gm, due + 86400);
  expect(await invoices(gm)).toMatchObject([
    {
      description: "Travelers 3",
      lines: [{ amount: 4 }],
      rewards: [{ amount: 6 }],
      catalog: {
        inputs: { fare: 12, travelers: 3 },
        rolls: { travelers: 0 },
        corrections: { travelers: 3 },
      },
    },
  ]);
});

const price = '[data-catalog-prices] [data-currency-label="gp"]';
const reward = '[data-rewards] [data-currency-label="sp"]';

async function setOverride(editor, field, selector, original, replacement) {
  const mode = editor.locator("[data-variation-mode=" + field + "]");
  await expect(mode).toHaveValue("inherit");
  await expect(editor.locator("[data-variation-inherit=" + field + "]")).toContainText(original);
  await mode.selectOption("custom");
  await expect(editor.locator(selector)).toHaveValue(original);
  await editor.locator(selector).fill(replacement);
  await editor.locator("[data-variation-apply]").click();
  await expect(editor).toBeHidden();
}

async function lodging(ledger) {
  await ledger.getByRole("button", { name: "New Service", exact: true }).click();
  const form = ledger.getByRole("form", { name: "New Service" });
  await form.locator("[name=name]").fill("Lodging");
  await addParameter(form, "nights", "number");
  await form.locator(price).fill("5 * @nights");
  await form.locator(reward).fill("@nights + 1");
  await form.getByRole("button", { name: "Add variation", exact: true }).click();
  await ledger.getByRole("button", { name: "Save and continue" }).click();
  const editor = ledger.locator(".invoices-variation-editor:visible");
  await editor.getByLabel("Name", { exact: true }).fill("Private");
  await setOverride(editor, "price", price, "5 * @nights", "8 * @nights");
}

async function inn(ledger) {
  await ledger.getByRole("button", { name: "Places", exact: true }).click();
  await ledger.getByRole("button", { name: "New Place", exact: true }).click();
  const form = ledger.getByRole("form", { name: /^(New|Edit) Place$/ });
  await form.getByLabel("Name", { exact: true }).fill("Inn");
  await selectPlaceService(form, "Lodging");
  const editor = form.locator(".invoices-variation-editor:visible");
  await form.getByRole("button", { name: "Edit Lodging", exact: true }).click();
  await form.page().locator(".invoices-draft-dialog [value=save]").click();
  await setOverride(editor, "rewards", reward, "@nights + 1", "2 * @nights");
  await form.locator("[data-place-disclosure]").click();
  await form.getByRole("button", { name: "Edit Private", exact: true }).click();
  await expect(editor.locator("[data-variation-inherit=rewards]")).toContainText("2 * @nights");
  await setOverride(editor, "price", price, "8 * @nights", "9 * @nights");
  await saveEntry(form);
}

test("Inherited expressions persist through variation and Place editors into review", async ({
  world,
}) => {
  const { gm } = world;
  const seed = await seedActor(gm);
  const ledger = await openCatalog(gm);
  await lodging(ledger);
  await inn(ledger);
  await gm.reload();
  await openManager(gm);
  const pane = await quote(gm, /^Lodging/, seed);
  await expect(pane.locator(price)).toHaveValue("5 * @nights");
  await expect(pane.locator(reward)).toHaveValue("@nights + 1");
  await selectEntry(pane, "Place", /^Inn/);
  await expect(pane.locator(price)).toHaveValue("5 * @nights");
  await expect(pane.locator(reward)).toHaveValue("2 * @nights");
  await selectEntry(pane, "Variant", /^Private/);
  await expect(pane.locator(price)).toHaveValue("9 * @nights");
  await expect(pane.locator(reward)).toHaveValue("2 * @nights");
  await pane.getByLabel("nights", { exact: true }).fill("3");
  await pane.getByRole("button", { name: "Review transaction" }).click();
  await expectCharge(pane, 27);
  await expect(transactionReview(pane).locator(".invoices-reward-indicator strong")).toHaveText(
    "+6",
  );
});
