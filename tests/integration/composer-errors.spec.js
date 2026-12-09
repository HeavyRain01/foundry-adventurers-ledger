import { selectEntry } from "./helpers/catalog-choice.js";
import { openComposePane, sizeComposePane } from "./helpers/compose-pane.js";
import { seedActor, setCustomDescription } from "./helpers/invoice.js";
import { chooseRecipient } from "./helpers/recipients.js";
import { seedEffect, seedServices } from "./helpers/service-list.js";
import { expect, test } from "./helpers/world.js";

test("Service review combines recipient and required input errors and accepts inherited charges", async ({
  world,
}, info) => {
  const { gm } = world;
  const seed = await seedActor(gm);
  await seedEffect(gm, seed.actorId);
  await seedServices(gm, seed.actorId);
  const pane = await openComposePane(gm);
  await pane.getByRole("radio", { name: "Service quote", exact: true }).check();
  await selectEntry(pane, "Service", /^Courier /);
  const review = pane.getByRole("button", { name: "Review transaction" });
  const errors = pane.locator("[data-catalog-result]");
  await sizeComposePane(pane, 1360);
  await review.click();
  await expect(errors).toContainText("Select a recipient");
  await expect(errors).toContainText("parcel");
  await expect(errors).not.toContainText("charge or reward");
  await expect(pane.locator("[data-compose-invalid]")).toHaveCount(2);
  await pane.screenshot({ path: info.outputPath("service-errors.png") });
  await sizeComposePane(pane, 326);
  await review.click();
  await pane.screenshot({ path: info.outputPath("service-errors-narrow.png") });
  await chooseRecipient(pane, seed.actorId, seed.payerId);
  await pane.getByLabel("parcel", { exact: true }).fill("2");
  await expect(errors).toBeHidden();
  await review.click();
  await expect(gm.locator("[data-charge-ratio]").first()).toHaveText("2/20");
});

test("Missing table and invalid timing join other errors and reward-only review recovers", async ({
  world,
}) => {
  const { gm } = world;
  const seed = await seedActor(gm);
  const pane = await openComposePane(gm);
  await setCustomDescription(pane, "{{rollTable}}");
  await pane.getByRole("radio", { name: "Schedule once" }).check();
  await pane.locator("[data-date=first] input").fill("invalid");
  const errors = pane.locator("[data-custom-result]");
  await pane.getByRole("button", { name: "Review transaction" }).click();
  await expect(errors).toContainText("Drop a RollTable");
  await expect(errors).toContainText("charge or reward");
  await expect(errors).toContainText("Select a recipient");
  await expect(errors).toContainText("Enter a transaction name");
  await expect(pane.locator("[data-schedule-editor]")).toHaveAttribute("aria-invalid", "true");
  await pane.getByRole("radio", { name: "Send now" }).check();
  await expect(pane.locator("[data-schedule-editor]")).not.toHaveAttribute("aria-invalid", "true");
  await setCustomDescription(pane, "Reward");
  await chooseRecipient(pane, seed.actorId, seed.payerId);
  await pane.locator("[name=title]").fill("Reward");
  await pane.locator("[data-rewards] [data-currency-amount]").first().fill("1");
  await expect(errors).toBeHidden();
  await pane.getByRole("button", { name: "Review transaction" }).click();
  await expect(gm.locator(".invoices-invoice-reward-circles")).toBeVisible();
});
