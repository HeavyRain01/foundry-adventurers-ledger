import { expect } from "./world.js";
import { catalogRecord, seedServices } from "./service-list.js";
import { seedActor } from "./invoice.js";

export async function seedCatalogFolders(gm) {
  const { actorId } = await seedActor(gm);
  const { serviceId } = await seedServices(gm, actorId);
  const placeId = await catalogRecord(gm, { kind: "place", name: "North Gate" });
  await catalogRecord(gm, { kind: "attachment", name: "Courier", placeId, serviceId, terms: {} });
  return gm.evaluate(
    async ({ serviceId, placeId }) => {
      const folder = async (name, parent) =>
        (
          await foundry.documents.Folder.create({
            name,
            folder: parent,
            type: "JournalEntry",
            color: "#6ac7c0",
          })
        ).id;
      const root = "advLedgrJournal2";
      const red = await folder("Redania", root);
      const city = await folder("Tretogor", red);
      const other = await folder("Seasonal", root);
      const region = await folder("Pontar", "advLedgrJournal3");
      await game.journal.get(serviceId).update({ folder: city });
      await game.journal.get(placeId).update({ folder: region });
      return { root, red, city, other, serviceId, placeId, region };
    },
    { serviceId, placeId },
  );
}

export async function createFolder(gm, manager, name) {
  await manager.locator("[data-folder-create]:visible").click();
  const field = gm.locator(".invoices-folder-settings [name=name]");
  await field.fill(name);
  await gm.getByRole("button", { name: "Create folder", exact: true }).click();
  const card = manager.locator("[data-folder-card]:visible").filter({ hasText: name });
  await expect(card).toBeVisible();
  await card.locator("[data-folder-open]").click();
}
