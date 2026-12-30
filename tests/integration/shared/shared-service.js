import { expect, test } from "../helpers/world.js";
import { catalogRecord } from "../helpers/service-list.js";
import { openServiceComposer } from "../helpers/catalog.js";
import { createParty } from "../helpers/shared-flow.js";
import { openManager } from "../helpers/manager.js";
import { chooseRecipient } from "../helpers/recipients.js";
import { seedActor } from "../helpers/invoice.js";

function equipment(gm) {
  return gm.evaluate(async () => {
    const item = await foundry.documents.Item.create({
      name: "Longsword",
      type: "loot",
      img: "icons/weapons/swords/sword-guard-steel-green.webp",
      system: { quantity: 1 },
    });
    return item.uuid;
  });
}

export async function createService(gm, mixed) {
  const actors = [await seedActor(gm)];
  if (mixed) actors.push(...(await createParty(gm)));
  while (actors.length < 5) actors.push(await seedActor(gm));
  const tender = '["actor","system.currency.gp",null,null]';
  const name = mixed ? "Trading post exchange" : "Tavern dinner";
  const uuid = mixed && (await equipment(gm));
  await catalogRecord(gm, {
    kind: "service",
    name,
    parameters: [],
    terms: {
      source: { type: "text", text: "Group order" },
      price: [{ tender, amount: 5 }],
      rewards: mixed ? [{ uuid, amount: 1 }] : [],
    },
  });
  const form = await openServiceComposer(await openManager(gm), actors[0].actorId, name);
  for (const other of actors.slice(1)) await chooseRecipient(form, other.actorId, other.payerId);
  await expect(form.locator("[data-service-pricing]")).toBeHidden();
  await form.locator('[data-delivery="shared"]').click();
  await form.locator("[data-selected-only]").check();
  return form;
}

export async function expectPricingPlacement(form, narrow) {
  const panel = form.locator("[data-adjustment=price]");
  const input = panel.getByRole("checkbox", { name: "Price per Actor" });
  await expect(input).toBeVisible();
  await expect(form.locator("[data-price-per-actor]")).toHaveCount(1);
  const items = await panel.locator("[data-include-items]").boundingBox();
  const toggle = await input.boundingBox();
  const count = await panel.locator("[data-service-pricing] output").boundingBox();
  const total = await panel.locator("[data-adjustment-preview]").boundingBox();
  const middle = (box) => box.y + box.height / 2;
  expect(Math.abs(middle(toggle) - middle(count))).toBeLessThan(3);
  if (narrow) expect(toggle.y).toBeGreaterThan(items.y + items.height);
  else expect(Math.abs(middle(toggle) - middle(items))).toBeLessThan(3);
  expect(total.y).toBeGreaterThan(toggle.y + toggle.height);
  const mode = (await input.isChecked()) ? "per-actor" : "group";
  const name = `price-${mode}-${narrow ? "narrow" : "wide"}.png`;
  await panel.screenshot({ path: test.info().outputPath(name) });
}

export async function checkPricingDraft(form) {
  await form.getByRole("radio", { name: "Custom quote" }).check();
  const custom = form.page().locator("[data-one-off-composer]");
  await expect(custom).toBeVisible();
  await expect(custom.locator("[data-price-per-actor]")).toHaveCount(0);
  await custom.getByRole("radio", { name: "Service quote" }).check();
  await expect(form.locator("[data-price-per-actor]")).toBeChecked();
  await expect(form.locator(".invoices-quote-terms__line strong")).toHaveText(["25", "+1"]);
}
