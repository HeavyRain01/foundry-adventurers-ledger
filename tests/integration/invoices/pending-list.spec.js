import { compose, seedActor } from "../helpers/invoice.js";
import { chooseRecipient } from "../helpers/recipients.js";
import { expect, test } from "../helpers/world.js";

test("GM Invoices lists individual and shared quotes and preserves filters on return", async ({
  world,
}) => {
  const { gm } = world;
  const first = await seedActor(gm);
  const second = await seedActor(gm);
  const toll = await compose(gm, { ...first, description: "Bridge toll", amount: 5 });
  await toll.locator("[data-direct-delivery]").click();
  const dinner = await compose(gm, { ...first, description: "Dinner", amount: 10 });
  await chooseRecipient(dinner, second.actorId, second.payerId);
  await dinner.locator('[data-delivery="shared"]').click();
  await dinner.locator("[data-custom-preview]").click();
  await gm.locator(".invoices-review-page [data-action=issue]").click();
  const pane = gm.locator('[data-manager-panel="invoice"]:visible');
  await expect(pane.locator("[data-shared-root]")).toBeVisible();
  await gm.locator('[data-pane-controls]:visible [data-pane-destination][value="invoice"]').click();
  const cards = pane.locator(".invoices-history-record-card__title");
  await expect(cards).toHaveCount(2);
  await pane.locator("[name=recipientId]").selectOption(first.payerId);
  await pane.locator("[name=status]").selectOption("pending");
  await pane.locator("[name=type]").selectOption("shared");
  await expect(cards).toHaveText("Dinner");
  await cards.press("Enter");
  await expect(pane.locator("[data-shared-root]")).toBeVisible();
  await pane.locator("[data-card-collection]").click();
  await expect(cards).toBeFocused();
  await verifyIndividual(pane, cards);
});

async function verifyIndividual(pane, cards) {
  await expect(pane.locator("[name=type]")).toHaveValue("shared");
  await pane.locator("[name=type]").selectOption("regular");
  await expect(cards).toHaveText("Bridge toll");
  await cards.click();
  await expect(pane.locator("[data-invoice-remind]")).toBeVisible();
  await expect(pane.locator("[data-action=accept]")).toHaveCount(0);
  const back = pane.locator("[data-card-collection]");
  await expect(back).toHaveText("Invoices");
  await back.click();
  await expect(cards).toBeFocused();
  await expect(pane.locator("[name=type]")).toHaveValue("regular");
}
