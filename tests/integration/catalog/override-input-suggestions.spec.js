import {
  chooseServiceImage,
  openCatalogSection,
  saveEntry,
  serviceDescription,
} from "../helpers/catalog.js";
import { openManager } from "../helpers/manager.js";
import { catalogRecord } from "../helpers/service-list.js";
import { expect, test } from "../helpers/world.js";

async function seedLinks(gm) {
  const placeId = await catalogRecord(gm, { kind: "place", name: "Depot" });
  for (const [name, input] of [
    ["Courier", "parcels"],
    ["Lodging", "nights"],
  ]) {
    const serviceId = await catalogRecord(gm, {
      kind: "service",
      name,
      parameters: [{ name: input, type: "number" }],
      terms: { source: { type: "text", text: "Base" } },
    });
    await catalogRecord(gm, { kind: "attachment", name, placeId, serviceId, terms: {} });
    if (name === "Courier")
      await catalogRecord(gm, { kind: "variant", name: "Express", serviceId, terms: {} });
  }
}

async function completeOverride(form, name, input, action) {
  await form.getByRole("button", { name: "Edit " + name, exact: true }).click();
  const editor = form.locator(".invoices-terms-override-editor");
  await editor.locator("[data-variation-mode=description]").selectOption("custom");
  await serviceDescription(editor).fill("Total {{");
  const options = editor.locator("[role=option][data-option]");
  await expect(options).toHaveCount(1);
  await expect(options).toHaveAttribute("data-option", input);
  await options.click();
  await expect(serviceDescription(editor)).toHaveText("Total {{" + input + "}}");
  await editor.getByRole("button", { name: action, exact: true }).click();
}

test("Place overrides complete only the linked Service inputs and save immediately", async ({
  world,
}) => {
  await seedLinks(world.gm);
  const ledger = await openCatalogSection(await openManager(world.gm), "Places");
  const card = ledger.locator("[data-place-card]").filter({ hasText: "Depot" });
  const edit = card.getByRole("button", { name: "Edit", exact: true });
  await edit.click();
  const form = ledger.getByRole("form", { name: "Edit Place" });
  await completeOverride(form, "Courier", "parcels", "Save changes");
  await form.getByRole("button", { name: "Courier", exact: true }).click();
  await completeOverride(form, "Express", "parcels", "Save changes");
  await completeOverride(form, "Lodging", "nights", "Cancel");
  await ledger.locator(".invoices-draft-dialog [value=discard]").click();
  await saveEntry(form);
  await edit.click();
  await form.getByRole("button", { name: "Courier", exact: true }).click();
  for (const name of ["Courier", "Express", "Lodging"]) {
    await form.getByRole("button", { name: "Edit " + name, exact: true }).click();
    const editor = form.locator(".invoices-terms-override-editor");
    if (name === "Lodging")
      await expect(editor.locator("[data-variation-mode=description]")).toHaveValue("inherit");
    else await expect(serviceDescription(editor)).toHaveText("Total {{parcels}}");
    await editor.getByRole("button", { name: "Cancel", exact: true }).click();
  }
});

test("An image-only Place variation override survives saving and can resume inheritance", async ({
  world,
}) => {
  await seedLinks(world.gm);
  const ledger = await openCatalogSection(await openManager(world.gm), "Places");
  const edit = ledger
    .locator("[data-place-card]")
    .getByRole("button", { name: "Edit", exact: true });
  const form = ledger.getByRole("form", { name: "Edit Place" });
  const override = form.locator(".invoices-terms-override-editor");
  const image = "icons/svg/coins.svg";
  await edit.click();
  await form.getByRole("button", { name: "Courier", exact: true }).click();
  await form.getByRole("button", { name: "Edit Express" }).click();
  await chooseServiceImage(override, image);
  await override.locator("[data-variation-apply]").click();
  await saveEntry(form);
  await edit.click();
  await form.getByRole("button", { name: "Courier", exact: true }).click();
  const row = form.locator("[data-place-variant-row]");
  await expect(row.locator("img")).toHaveAttribute("src", image);
  await row.locator("[data-place-link-edit]").click();
  await override.locator("[data-restore-image]").click();
  await override.locator("[data-variation-apply]").click();
  await expect(row.locator("[data-place-link-delete]")).toHaveCount(0);
  await saveEntry(form);
});
