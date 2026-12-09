import { selectEntry } from "./helpers/catalog-choice.js";
import { openComposePane, sizeComposePane } from "./helpers/compose-pane.js";
import { compose, seedActor } from "./helpers/invoice.js";
import { chooseRecipient } from "./helpers/recipients.js";
import { seedEffect, seedServices } from "./helpers/service-list.js";
import { expect, test } from "./helpers/world.js";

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
  await chooseRecipient(pane, seed.actorId, seed.payerId);
  await pane.locator("[name=title]").fill("Hall rental");
  await direct.click();
  await expect(pane.locator("[data-catalog-prices]")).toHaveAttribute("aria-invalid", "true");
  await expect(pane.locator("[data-custom-result]")).toContainText("charge or reward");
  await expect(pane.locator("[data-custom-result]")).toBeInViewport({ ratio: 1 });
  await pane.screenshot({ path: info.outputPath("quote-validation.png") });
  expect(await invoiceCount(gm)).toBe(0);
});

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
  const receipt = gm.locator("[data-delivery-receipt]");
  await expect(receipt).toContainText("2 recipients");
  await receipt.screenshot({ path: info.outputPath("delivery-receipt.png") });
  await receipt.getByRole("button", { name: "Transaction history" }).click();
  await expect(gm.locator('[data-manager-panel="history"]:visible')).toBeVisible();
  await expect(gm.getByRole("dialog", { name: "Review transaction" })).toHaveCount(0);
});

test("Schedule queues the Service draft without opening Review", async ({ world }) => {
  const { gm } = world;
  const seed = await seedActor(gm);
  await seedEffect(gm, seed.actorId);
  await seedServices(gm, seed.actorId);
  const host = await openComposePane(gm);
  await host.getByRole("radio", { name: "Service quote" }).check();
  await selectEntry(host, "Service", /^Courier /);
  await chooseRecipient(host, seed.actorId, seed.payerId);
  await host.getByLabel("parcel", { exact: true }).fill("2");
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
  await expect(gm.getByRole("dialog", { name: "Review transaction" })).toHaveCount(0);
});
