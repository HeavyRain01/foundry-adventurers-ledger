import { openCatalog } from "../helpers/catalog.js";
import { seedActor } from "../helpers/invoice.js";
import { catalogRecord } from "../helpers/service-list.js";
import { expect, test } from "../helpers/world.js";

function seedVariation(gm, serviceId, name, amount) {
  return catalogRecord(gm, {
    kind: "variant",
    serviceId,
    name,
    terms: { price: [{ tender: '["actor","system.currency.gp",null,null]', amount }] },
  });
}

test("Each Service variation starts a draft with its own selection and terms", async ({
  world,
}) => {
  const { gm } = world;
  await seedActor(gm);
  const serviceId = await catalogRecord(gm, {
    kind: "service",
    name: "Common room bunk",
    terms: { source: { type: "text", text: "A bed for the night." } },
  });
  const privateId = await seedVariation(gm, serviceId, "Private", 9);
  const sharedId = await seedVariation(gm, serviceId, "Shared", 4);
  const ledger = await openCatalog(gm);
  for (const [name, amount, variantId] of [
    ["Private", 9, privateId],
    ["Shared", 4, sharedId],
  ]) {
    await openServiceCard(ledger, serviceId);
    await expect(ledger.locator("[data-description-toggle]")).toBeHidden();
    await ledger.getByRole("button", { name: "Start transaction for " + name }).click();
    const draft = ledger.locator('[data-manager-panel="compose"]:visible');
    await expect(draft.locator("[name=serviceId]")).toHaveValue(serviceId);
    await expect(draft.locator("[name=variantId]")).toHaveValue(variantId);
    await expect(
      draft.locator("[data-catalog-prices]").getByRole("textbox", { name: "Gold" }),
    ).toHaveValue(String(amount));
  }
});

async function openServiceCard(ledger, serviceId) {
  await ledger
    .getByRole("navigation", { name: "Pane 1 destination" })
    .getByRole("button", { name: "Services", exact: true })
    .click();
  const card = ledger.locator(".invoices-service-card-profile:visible");
  if (!(await card.count()))
    await ledger.locator(`[data-catalog-detail="${serviceId}"]:visible`).click();
}
