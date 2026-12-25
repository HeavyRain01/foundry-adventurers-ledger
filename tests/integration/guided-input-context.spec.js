import { test, expect } from "./helpers/world.js";
import { seedActor } from "./helpers/invoice.js";
import { chooseRecipient } from "./helpers/recipients.js";
import { guidedPane, capture } from "./helpers/guided.js";
import { catalogRecord } from "./helpers/service-list.js";
import { selectEntry } from "./helpers/catalog-choice.js";

async function startService(gm, parameters, rewards) {
  const { actorId, payerId } = await seedActor(gm);
  await catalogRecord(gm, {
    kind: "service",
    name: "Guild delivery",
    parameters,
    terms: { source: { type: "text", text: "Delivered." }, price: [], rewards },
  });
  const host = await guidedPane(gm, 740);
  await host.getByRole("radio", { name: "Service quote" }).check();
  await selectEntry(host, "Service", "Guild delivery");
  await host.locator("[data-guide-next]").click();
  await chooseRecipient(host, actorId, payerId);
  await host.locator("[data-guide-next]").click();
  await expect(host).toHaveAttribute("data-guided-step", "inputs");
  return host;
}

test("An inline roll alone is visible without requiring a GM action", async ({ world: { gm } }) => {
  const host = await startService(
    gm,
    [{ name: "bonus", type: "inlineRoll", formula: "2d4" }],
    [{ tenderId: '["actor","system.currency.sp",null,null]', parameter: "bonus" }],
  );
  const card = host.locator("[data-inline-roll]");
  await expect(card).toBeVisible();
  await expect(card).toContainText("Average 5");
  await expect(host.locator("[data-adjustment-summary]")).toContainText("≈5");
  await expect(card.locator("[data-use]:visible")).toHaveText(["Rewards"]);
  await expect(host.locator("[data-guide-next]")).toBeEnabled();
  await capture(host, "roll-only");
  await host.locator("[data-compose-view=full]").check();
  await expect(card).toBeHidden();
  await expect(host.locator(".invoices-quote-inputs:visible")).toHaveCount(0);
  await host.locator("[data-compose-view=guided]").check();
  await host.locator("[data-guide-next]").click();
  await expect(host).toHaveAttribute("data-guided-step", "rewards");
  await expect(host.locator("[data-input-summary] [data-used-here]")).toContainText("2d4");
  await expect(host.locator("[data-draft-summary] [data-side]")).toHaveCount(0);
  await expect(host.locator("[data-adjustment=rewards] [data-guided-comparison]")).toContainText(
    "≈5",
  );
  await checkRollReview(host);
});

async function checkRollReview(host) {
  await host.locator("[data-guide-review]").click();
  const review = host.locator("[data-review-invoice]");
  await expect(review.locator("[data-roll-estimate]")).toHaveText("≈5");
  const header = host.locator(".invoices-review-page__header");
  await expect(header.locator("[data-estimate-note]")).toBeVisible();
  await expect(header).toContainText("Average 5");
  await capture(host, "roll-review");
}

async function pasteItem(host, uuid) {
  const drop = host.locator("[data-item-target]");
  await expect(drop).toHaveText("Drop an Item here.");
  await expect(host.locator("[data-guided-footer]")).not.toContainText("UUID");
  await drop.focus();
  await expect(drop).toBeFocused();
  await drop.evaluate((target, id) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", id);
    target.dispatchEvent(
      new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }),
    );
  }, uuid);
}

test("An Item UUID pasted into the Guided drop zone supplies the reward", async ({
  world: { gm },
}) => {
  const uuid = await gm.evaluate(
    async () => (await foundry.documents.Item.create({ name: "Sealed letter", type: "loot" })).uuid,
  );
  const host = await startService(
    gm,
    [{ name: "letter", type: "item" }],
    [{ itemInput: "letter", amount: 1 }],
  );
  await pasteItem(host, uuid);
  await expect(host.locator("[data-item-slot] [data-item-link]")).toHaveText("Sealed letter");
  await host.locator("[data-guide-next]").click();
  const link = host.locator("[data-rewards] [data-item-link]");
  await expect(link).toHaveText("Sealed letter");
  await link.press("Enter");
  await expect
    .poll(() => gm.evaluate((id) => game.items.get(id).sheet.rendered, uuid.split(".").pop()))
    .toBe(true);
});
