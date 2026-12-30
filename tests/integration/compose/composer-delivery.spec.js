import { selectEntry } from "../helpers/catalog-choice.js";
import { openComposePane, sizeComposePane } from "../helpers/compose-pane.js";
import { compose, seedActor } from "../helpers/invoice.js";
import { chooseRecipient } from "../helpers/recipients.js";
import { seedEffect, seedServices } from "../helpers/service-list.js";
import { expect, test } from "../helpers/world.js";

test.use({ inspectReceipts: true });

async function invoiceCount(gm) {
  return gm.evaluate(
    async () => (await game.modules.get("adventurers-ledger").api.listInvoices()).length,
  );
}

test("Missing recipients and missing price or rewards focus the failing group", async ({
  world,
}, info) => {
  const { gm } = world;
  const seed = await seedActor(gm);
  const pane = await openComposePane(gm);
  const direct = pane.getByRole("button", { name: "Just send" });
  await direct.click();
  await expect(pane.locator("[data-recipient-picker]")).toHaveAttribute("aria-invalid", "true");
  const errors = pane.locator("[data-custom-result]");
  await checkAllErrors(pane, errors, info);
  await chooseRecipient(pane, seed.actorId, seed.payerId);
  await expect(errors).not.toContainText("Select a recipient");
  await expect(errors).toContainText("Enter a transaction name");
  await sizeComposePane(pane, 1360);
  await pane.locator("[name=title]").fill("Hall rental");
  await direct.click();
  await expect(pane.locator("[data-catalog-prices]")).toHaveAttribute("aria-invalid", "true");
  await expect(errors).toContainText("charge or reward");
  await expect(errors).toBeInViewport({ ratio: 1 });
  await pane.screenshot({ path: info.outputPath("quote-validation.png") });
  expect(await invoiceCount(gm)).toBe(0);
});

async function checkAllErrors(pane, errors, info) {
  await expect(errors).toContainText("Select a recipient");
  await expect(errors).toContainText("Enter a transaction name");
  await expect(errors).toContainText("charge or reward");
  await expect(pane.locator("[data-compose-invalid]")).toHaveCount(4);
  await sizeComposePane(pane, 1360);
  await pane.screenshot({ path: info.outputPath("all-errors.png") });
  await sizeComposePane(pane, 326);
  await pane.getByRole("button", { name: "Review transaction" }).click();
  await expect(errors).toBeInViewport({ ratio: 1 });
  await pane.screenshot({ path: info.outputPath("all-errors-narrow.png") });
}

async function captureHeader(host, width, info) {
  await sizeComposePane(host, width);
  const heading = host.locator(".invoices-transaction__heading");
  const buttons = heading.locator("[data-review-action] button:visible");
  const dimensions = await buttons.evaluateAll((elements) =>
    elements.map((element) => {
      const { width, height } = element.getBoundingClientRect();
      const { fontSize, fontWeight, fontFamily } = getComputedStyle(element);
      return { width, height, fontSize, fontWeight, fontFamily };
    }),
  );
  expect(dimensions).toHaveLength(2);
  expect(dimensions[0]).toEqual(dimensions[1]);
  expect(dimensions[0]).toMatchObject({ width: 184, height: 48 });
  const path = info.outputPath("delivery-" + width + ".png");
  await heading.screenshot({ path });
  await info.attach("Composer delivery " + width, { path, contentType: "image/png" });
}

test("Just send validates the draft and issues once to each selected recipient", async ({
  world,
}, info) => {
  const { gm } = world;
  const seed = await seedActor(gm, { shared: true });
  const form = await compose(gm, { ...seed, description: "Passage", amount: 2 });
  await chooseRecipient(form, seed.actorId, seed.bystanderId);
  const direct = form.getByRole("button", { name: "Just send" });
  const title = form.locator("[name=title]");
  await title.fill("");
  await direct.click();
  await expect(title).toBeFocused();
  await expect(title).toHaveAttribute("aria-invalid", "true");
  await expect(form.locator("[data-custom-result]")).toBeVisible();
  expect(await invoiceCount(gm)).toBe(0);
  await title.fill("Passage");
  await captureHeader(form, 1360, info);
  await captureHeader(form, 326, info);
  await direct.press("Enter");
  await expect.poll(() => invoiceCount(gm)).toBe(2);
  await checkGroupReceipt(gm, info);
});

async function checkGroupReceipt(gm, info) {
  const receipt = gm.locator("[data-delivery-receipt]");
  await expect(receipt).toContainText("2 recipients");
  await receipt.screenshot({ path: info.outputPath("delivery-receipt.png") });
  await expect(receipt.locator("img")).toHaveCount(2);
  const links = receipt.locator("[data-delivery-open]");
  await expect(links).toHaveCount(2);
  const ids = await links.evaluateAll((buttons) => buttons.map((b) => b.dataset.deliveryOpen));
  expect(new Set(ids).size).toBe(2);
  await gm.setViewportSize({ width: 828, height: 540 });
  await gm.screenshot({ path: info.outputPath("receipt-overlay.png") });
  const box = await receipt.boundingBox();
  expect(Math.abs(box.x + box.width / 2 - 414)).toBeLessThan(2);
  expect(Math.abs(box.y + box.height / 2 - 270)).toBeLessThan(2);
  await gm.setViewportSize({ width: 1440, height: 1000 });
  await links.last().click();
  await expect(
    gm.locator('[data-manager-panel="history"]:visible [data-invoice-status]'),
  ).toBeVisible();
  await expect(gm.locator('[data-manager-panel="history"]:visible')).toBeVisible();
  await expect(gm.locator(".invoices-review-page:visible")).toHaveCount(0);
}

test("Schedule queues the Service draft without opening Review", async ({ world }, info) => {
  const { gm } = world;
  const seed = await seedActor(gm);
  await seedEffect(gm, seed.actorId);
  await seedServices(gm, seed.actorId);
  const host = await openComposePane(gm);
  await host.getByRole("radio", { name: "Service quote" }).check();
  await selectEntry(host, "Service", /^Courier /);
  await chooseRecipient(host, seed.actorId, seed.payerId);
  await host.getByLabel("parcel", { exact: true }).fill("2");
  await captureHeader(host, 1360, info);
  await captureHeader(host, 326, info);
  await host.getByRole("radio", { name: "Schedule once" }).check();
  await host.getByRole("button", { name: "Schedule", exact: true }).click();
  await expect
    .poll(() =>
      gm.evaluate(
        async () => (await game.modules.get("adventurers-ledger").api.listSeries()).length,
      ),
    )
    .toBe(1);
  expect(await invoiceCount(gm)).toBe(0);
  const receipt = gm.locator("[data-delivery-receipt]");
  await checkScheduleReceipt(gm, receipt, info);
});

async function checkScheduleReceipt(gm, receipt, info) {
  await receipt.screenshot({ path: info.outputPath("receipt-schedule.png") });
  const button = receipt.getByRole("button", { name: "Open schedule" });
  const seriesId = await button.getAttribute("data-delivery-open");
  await button.click();
  const panel = gm.locator('[data-manager-panel="series"]:visible');
  await panel.getByRole("button", { name: "Edit schedule" }).click();
  await panel.getByLabel("parcel", { exact: true }).fill("3");
  await panel.getByRole("button", { name: "Save and notify" }).click();
  await expect(receipt).toContainText("Schedule updated");
  await expect(button).toHaveAttribute("data-delivery-open", seriesId);
  await receipt.screenshot({ path: info.outputPath("receipt-edited.png") });
  await receipt.getByRole("button", { name: "Open schedule" }).click();
  await expect(gm.locator('[data-schedule-action="edit"]:visible')).toBeVisible();
  await expect(gm.locator(".invoices-review-page:visible")).toHaveCount(0);
}

test("Reviewed receipt opens the issued invoice and supports modal dismissal", async ({
  world,
}, info) => {
  const { gm } = world;
  const warnings = [];
  gm.on("console", (message) => {
    if (message.text().includes("_applyAdd")) warnings.push(message.text());
  });
  const seed = await seedActor(gm);
  const popup = gm.locator("[data-delivery-receipt]");
  for (const action of ["close", "outside", "escape", "open"]) {
    const form = await compose(gm, { ...seed, description: "Passage " + action, amount: 2 });
    await form.getByRole("button", { name: "Review transaction" }).click();
    await gm.getByRole("button", { name: "Send to 1 recipient" }).click();
    await expect(popup).toBeVisible();
    await expect(popup.locator("img")).toHaveCount(1);
    if (action === "close") await popup.locator("[data-delivery-close]").click();
    if (action === "outside") await gm.mouse.click(15, 15);
    if (action === "escape") await gm.keyboard.press("Escape");
    if (action === "open") {
      await popup.screenshot({ path: info.outputPath("receipt-single.png") });
      await popup.locator("[data-delivery-open]").click();
    }
    await expect(popup).toHaveCount(0);
  }
  await expect(gm.locator("[data-invoice-status] .invoices-detail-header")).toContainText(
    "Passage open",
  );
  expect(warnings).toEqual([]);
});
