import { expect, test } from "./helpers/world.js";
import { historyRecord, seedActor, issue } from "./helpers/invoice.js";
import { chooseRecipient } from "./helpers/recipients.js";
import { seedServices, seedEffect } from "./helpers/service-list.js";
import { seedHistorySamples } from "./helpers/history-records.js";
import { openCatalog } from "./helpers/catalog.js";

async function copy(gm, name) {
  const record = await historyRecord(gm, name);
  await expect(record.locator("[data-copy-transaction]")).toBeVisible();
  await record.getByRole("button", { name: "Copy to Compose" }).press("Enter");
  const form = gm.locator('[data-manager-panel="compose"]:visible');
  await expect(form.locator("[name=title]")).toHaveValue(name);
  await expect(form.locator("[data-recipient-pair]:checked")).toHaveCount(1);
  await expect(form.getByRole("radio", { name: "Send now" })).toBeChecked();
  return form;
}

test("Copy a custom transaction into a fresh draft", async ({ world }) => {
  const { gm } = world;
  const seed = await seedActor(gm);
  await issue(gm, seed, "Inn stay", 5);
  const form = await copy(gm, "Inn stay");
  await expect(form.getByRole("radio", { name: "Custom quote" })).toBeChecked();
  await expect(form.locator("[data-catalog-prices] [data-currency-amount]").first()).toHaveValue(
    "5",
  );
  await expect(form.locator("[data-description-saved]")).toContainText("Inn stay");
  await form.getByRole("button", { name: "Review transaction" }).click();
  await expect(gm.getByRole("dialog", { name: "Review transaction" })).toBeVisible();
});

async function issueService(world) {
  const { gm } = world;
  const { actorId, payerId } = await seedActor(gm);
  await seedEffect(gm, actorId);
  const { serviceId } = await seedServices(gm, actorId);
  const manager = await openCatalog(gm);
  await manager
    .locator('[data-service-card="' + serviceId + '"]')
    .getByRole("button", { name: "Start transaction" })
    .click();
  const panel = gm.locator('[data-manager-panel="compose"]:visible');
  await chooseRecipient(panel, actorId, payerId);
  await panel.getByLabel("parcel", { exact: true }).fill("3");
  await panel.getByRole("button", { name: "Review transaction" }).click();
  await gm.getByRole("button", { name: "Send to 1 recipient" }).click();
  await expect(panel).toBeHidden();
  return serviceId;
}
test("Copy issued Service terms", async ({ world }) => {
  const { gm } = world;
  const serviceId = await issueService(world);
  await reprice(gm, serviceId);
  const form = await copy(gm, "Courier");
  await expect(form.locator("[data-description-saved]")).toContainText("Deliver a sealed parcel.");
  await expect(form.locator("[data-reward-lines] [name=rewardUuid]")).toHaveValue(
    /testCourierLucky$/,
  );
  await expect(form.locator("[name=serviceId]")).toHaveValue(serviceId);
  await expect(form.getByLabel("parcel", { exact: true })).toHaveValue("3");
  await expect(
    form.locator('[data-catalog-prices] [data-currency-amount*="currency.gp"]'),
  ).toHaveValue("3");
  await form.getByRole("button", { name: "Review transaction" }).click();
  const review = gm.getByRole("dialog", { name: "Review transaction" });
  await expect(review).toBeVisible();
  await review.getByRole("button", { name: "Send to 1 recipient" }).click();
  await expect(form).toBeHidden();
  await expect
    .poll(() =>
      gm.evaluate(async () =>
        (await game.modules.get("adventurers-ledger").api.listInvoices()).map(
          (row) => row.snapshot.lines[0].amount,
        ),
      ),
    )
    .toEqual([3, 3]);
});

test("Fall back to Custom after deleting the Service", async ({ world }) => {
  const { gm } = world;
  const serviceId = await issueService(world);
  await gm.evaluate(
    (serviceId) =>
      game.journal
        .get(serviceId)
        .delete()
        .then(() => true),
    serviceId,
  );
  const form = await copy(gm, "Courier");
  await expect(form.getByRole("radio", { name: "Custom quote" })).toBeChecked();
  await expect(
    form.locator('[data-catalog-prices] [data-currency-amount*="currency.gp"]'),
  ).toHaveValue("3");
  await expect(form.locator("[data-description-saved]")).toContainText("Deliver a sealed parcel.");
  await form.getByRole("button", { name: "Review transaction" }).click();
  await expect(gm.getByRole("dialog", { name: "Review transaction" })).toBeVisible();
});

test("Copy one paid occurrence and protect its edited draft", async ({ world: { gm } }) => {
  await seedHistorySamples(gm, await seedActor(gm));
  const form = await copy(gm, "Stable and feed");
  await expect(
    form.locator('[data-catalog-prices] [data-currency-amount*="currency.gp"]'),
  ).toHaveValue("3");
  await form.locator("[name=title]").fill("Another night");
  await gm
    .locator('[data-pane-controls]:visible [data-pane-destination][value="history"]')
    .first()
    .click();
  const button = gm.locator("[data-copy-transaction]:visible");
  if (!(await button.count()))
    await gm.locator("[data-history-open]:visible").filter({ hasText: "Stable and feed" }).click();
  await button.click();
  const dialog = gm.locator(".invoices-draft-dialog");
  await expect(dialog).toContainText("Another night");
  await dialog.press("Escape");
  await expect(button).toBeFocused();
  await button.click();
  await dialog.getByText("Open draft").click();
  await expect(form.locator("[name=title]")).toHaveValue("Another night");
  await expect
    .poll(() =>
      gm.evaluate(
        async () => (await game.modules.get("adventurers-ledger").api.listInvoices()).length,
      ),
    )
    .toBe(4);
});

test("A former recipient leaves an empty selection", async ({ world: { gm } }) => {
  await seedHistorySamples(gm, await seedActor(gm));
  const record = await historyRecord(gm, "Scout’s bounty");
  await record.locator("[data-copy-transaction]").click();
  const form = gm.locator('[data-manager-panel="compose"]:visible');
  await expect(form.locator("[name=title]")).toHaveValue("Scout’s bounty");
  await expect(form.locator("[data-recipient-pair]:checked")).toHaveCount(0);
  await expect(form.locator('[data-rewards] [data-currency-amount*="currency.gp"]')).toHaveValue(
    "8",
  );
});

async function reprice(gm, serviceId) {
  await gm.evaluate(async (serviceId) => {
    const doc = game.journal.get(serviceId);
    const key = "adventurers-ledger";
    const service = doc.getFlag(key, "catalogEntry");
    await doc.setFlag(key, "catalogEntry", {
      name: "Repriced courier",
      terms: {
        price: [{ tender: service.terms.price[0].tender, amount: 19 }],
        source: { type: "text", text: "A new description." },
        rewards: [],
      },
    });
  }, serviceId);
}
