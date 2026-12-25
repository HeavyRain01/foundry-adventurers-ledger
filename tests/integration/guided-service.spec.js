import { test, expect } from "./helpers/world.js";
import { seedActor } from "./helpers/invoice.js";
import { chooseRecipient } from "./helpers/recipients.js";
import { guidedPane, capture } from "./helpers/guided.js";
import { catalogRecord } from "./helpers/service-list.js";
import { advance, checkIn, invoiceCount, next } from "./helpers/inn-stay.js";
import { selectEntry } from "./helpers/catalog-choice.js";
import { sizeComposePane } from "./helpers/compose-pane.js";

async function checkServiceRewards(host) {
  const editor = host.locator("[data-rewards]");
  const math = host.locator("[data-adjustment=rewards]");
  for (const width of [2128, 1300, 740, 356]) {
    await sizeComposePane(host, width);
    const panel = await editor.boundingBox();
    const controls = await math.boundingBox();
    if (width >= 1300) expect(controls.x).toBeGreaterThan(panel.x + panel.width);
    else expect(controls.y).toBeGreaterThan(panel.y + panel.height);
    await capture(host, "adjustments-" + width);
    const summary = await host.locator("[data-draft-summary]").boundingBox();
    expect(summary.y).toBeGreaterThan(controls.y + controls.height);
  }
  await sizeComposePane(host, 2128);
}

async function courier(gm, width) {
  const actors = [await seedActor(gm), await seedActor(gm)];
  await catalogRecord(gm, {
    kind: "service",
    name: "Guild courier",
    parameters: [{ name: "parcel", type: "number" }],
    terms: {
      source: { type: "text", text: "Deliver a sealed parcel." },
      price: [{ tender: '["actor","system.currency.gp",null,null]', amount: 5 }],
      rewards: [{ tenderId: '["actor","system.currency.sp",null,null]', parameter: "parcel" }],
    },
  });
  const host = await guidedPane(gm, width);
  await host.getByRole("radio", { name: "Service quote" }).check();
  await expect(host.locator('[data-quote-field="serviceId"]')).toBeVisible();
  await selectEntry(host, "Service", "Guild courier");
  await expect(host.locator("[data-step]:visible")).toHaveCount(8);
  await capture(host, "quote");
  await step(host, "recipients");
  for (const { actorId, payerId } of actors) await chooseRecipient(host, actorId, payerId);
  await step(host, "inputs");
  await expect(host.locator("[data-guide-next]")).toBeDisabled();
  await host.getByLabel("parcel", { exact: true }).fill("2");
  await step(host, "price");
  const terms = await host.locator("[data-catalog-prices]").boundingBox();
  const math = await host.locator("[data-adjustment=price]").boundingBox();
  if (width >= 1000) expect(math.x).toBeGreaterThan(terms.x + terms.width);
  else expect(math.y).toBeGreaterThan(terms.y + terms.height);
  return host;
}

async function step(host, name) {
  await host.locator("[data-guide-next]").click();
  await expect(host).toHaveAttribute("data-guided-step", name);
  await capture(host, name);
}

async function delivery(host) {
  await step(host, "rewards");
  await expect(host.locator("[data-adjustment=rewards] [data-guided-comparison]")).toContainText(
    "2 Silver",
  );
  await step(host, "presentation");
  await step(host, "delivery");
  await host.getByRole("radio", { name: "Recurring", exact: true }).check();
  await capture(host, "recurring");
}

async function retainOffer(host) {
  const amount = host.locator("[data-share-owner]").first().locator("[data-share-amount]").first();
  await amount.fill("4");
  await amount.press("Tab");
  await expect(amount).toHaveValue("4");
  await host.locator("[data-compose-view=full]").check();
  await expect(host.locator("[data-review-invoice]")).toHaveCount(0);
  await host.locator("[data-compose-view=guided]").check();
  await host.locator("[data-guide-next]").click();
  await expect(amount).toHaveValue("4");
}

async function verifyMonthly(gm) {
  await expect.poll(() => invoiceCount(gm)).toBe(2);
  const records = await gm.evaluate(() => game.modules.get("adventurers-ledger").api.listSeries());
  expect(records).toHaveLength(1);
  expect(records[0].recipients).toHaveLength(2);
  for (const total of [4, 6, 8]) {
    const due = await next(gm);
    expect(due).toBeGreaterThan(0);
    await advance(gm, due + 1);
    await expect.poll(() => invoiceCount(gm)).toBe(total);
  }
  await expect.poll(() => next(gm)).toBeNull();
}

test("Service inputs feed four recurring invoices per Actor", async ({ world: { gm } }) => {
  await checkIn(gm);
  const host = await courier(gm, 740);
  await delivery(host);
  const count = host.locator("[data-installments]");
  await count.fill("0");
  await expect(host.locator("[data-guide-next]")).toBeDisabled();
  await count.fill("4");
  await host.locator("[data-repeat-clock]").fill("08:00");
  await expect(host.locator("[data-final-invoice]")).toContainText("4 April 2027 · 08:00");
  await host.getByRole("radio", { name: "Monthly", exact: true }).check();
  await expect(count).toHaveValue("4");
  await host.locator("[data-month-day]").fill("15");
  await expect(host.locator("[data-final-invoice]")).toContainText("15 June 2027 · 08:00");
  await expect(host.locator("[data-compose-prompt]")).toContainText("8 invoices");
  await capture(host, "monthly");
  await host.locator("[data-guide-next]").click();
  await expect(host.locator("[data-review-invoice]")).toBeVisible();
  await capture(host, "recurring-review");
  await host.getByRole("button", { name: "Schedule delivery" }).click();
  await verifyMonthly(gm);
});

async function checkSharedReview(host) {
  const page = host.locator(".invoices-review-page");
  const choices = page.locator(".invoices-preview-recipient__actors");
  await expect(choices.locator("[data-manager-view]")).toHaveCount(1);
  await expect
    .poll(() => choices.evaluate((row) => row.scrollHeight - row.clientHeight))
    .toBeLessThan(2);
  await capture(host, "shared-review");
  await capture(page.locator(".form-footer"), "shared-actions");
  await sizeComposePane(host, 740);
  await capture(host, "shared-740");
  await sizeComposePane(host, 356);
}

test("Switching Recurring to Shared requires an explicit delivery choice", async ({
  world: { gm },
}) => {
  const host = await courier(gm, 356);
  await delivery(host);
  const deliveryStep = host.locator("[data-progress] [data-step=delivery]");
  await host.locator("[data-step=recipients]").click();
  await host.locator("[data-delivery=shared]").click();
  await expect(deliveryStep).toHaveAttribute("data-attention", "");
  await capture(host, "revisit");
  await host.locator("[data-step=price]").click();
  await host.locator("[data-price-per-actor]").check();
  await expect(host.locator("[data-guided-comparison]:visible")).toContainText("10 Gold");
  await deliveryStep.press("Enter");
  await expect(deliveryStep).toHaveAttribute("data-attention", "");
  await capture(host, "delivery-attention");
  await expect(host.locator("[data-schedule-mode] :checked")).toHaveCount(0);
  await expect(host.locator("[data-guide-next]")).toBeDisabled();
  await host.locator("[data-compose-view=full]").check();
  await host.locator("[data-compose-view=guided]").check();
  await expect(host.locator("[data-schedule-mode] :checked")).toHaveCount(0);
  await host.locator("[data-schedule-mode] [value=now]").check();
  await expect(deliveryStep).not.toHaveAttribute("data-attention", "");
  await host.locator("[data-guide-next]").click();
  await expect(host.locator("[data-shared-preview]")).toBeVisible();
  await checkSharedTotals(host);
  await checkSharedReview(host);
  await retainOffer(host);
});

async function checkSharedTotals(host) {
  const totals = host.locator(".invoices-party-totals__term");
  await expect(totals).toHaveText(["10 gp", "2 sp"]);
  await expect(totals.locator("img")).toHaveCount(2);
  for (const icon of await totals.locator("img").all())
    await expect.poll(() => icon.evaluate((image) => image.naturalWidth)).toBeGreaterThan(0);
}

test("Wide Guided centers Service inputs above previews and keeps amounts beside math", async ({
  world: { gm },
}) => {
  const host = await courier(gm, 2128);
  const editor = host.locator("[data-catalog-prices]");
  expect((await editor.boundingBox()).width).toBeGreaterThan(1000);
  const math = host.locator("[data-adjustment=price]");
  expect((await math.boundingBox()).width).toBeGreaterThan(550);
  expect((await math.locator("[data-percent]").boundingBox()).height).toBeGreaterThan(54);
  const trigger = editor.locator("[data-expression-trigger]:visible").first();
  expect((await trigger.boundingBox()).width).toBeGreaterThan(54);
  await host.locator("[data-guide-back]").click();
  await expect(host.locator("[data-description-saved]")).toContainText("Deliver a sealed parcel.");
  await expect(host.locator("[data-quote-description]")).toBeVisible();
  await expect(host.locator("[data-description-edit]")).toBeHidden();
  await expect(host.locator("[data-adjustment-summary]")).toBeVisible();
  const parcel = await host.getByLabel("parcel", { exact: true }).boundingBox();
  expect(parcel.height).toBeGreaterThanOrEqual(60);
  expect((await host.locator("[data-quote-description]").boundingBox()).y).toBeGreaterThan(
    parcel.y + parcel.height,
  );
  await capture(host, "inputs-valid");
  await host.locator("[data-guide-next]").click();
  await step(host, "rewards");
  await checkServiceRewards(host);
  await step(host, "presentation");
  await step(host, "delivery");
});
