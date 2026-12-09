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

async function captureHeader(host, width, info) {
  await sizeComposePane(host, width);
  const heading = host.locator(".invoices-transaction__heading");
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
  expect(await invoiceCount(gm)).toBe(0);
  await title.fill("Passage");
  await captureHeader(form, 1360, info);
  await captureHeader(form, 326, info);
  await direct.press("Enter");
  await expect.poll(() => invoiceCount(gm)).toBe(2);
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
