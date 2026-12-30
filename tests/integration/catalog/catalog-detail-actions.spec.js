import { capturePlaceDetail } from "../helpers/place-detail.js";
import { captureManagerUI, openManager } from "../helpers/manager.js";
import { catalogRecord } from "../helpers/service-list.js";
import { expect, test } from "../helpers/world.js";

const serviceName = "Courier with an unusually long service name";
const price = (amount) => [{ tender: '["actor","system.currency.gp",null,null]', amount }];

async function seedCatalog(gm) {
  const serviceId = await catalogRecord(gm, {
    kind: "service",
    name: serviceName,
    parameters: [],
    terms: { price: price(5) },
  });
  const variantId = await catalogRecord(gm, {
    kind: "variant",
    name: "Express",
    serviceId,
    terms: { price: price(8) },
  });
  const spareVariantId = await catalogRecord(gm, {
    kind: "variant",
    name: "Overnight",
    serviceId,
    terms: {},
  });
  await seedPlace(gm, serviceId, variantId, spareVariantId);
}

function seedPlace(gm, serviceId, variantId, spareVariantId) {
  return catalogRecord(gm, {
    kind: "place",
    name: "Guild Hall",
    version: 4,
    links: [
      {
        attachment: { id: "courierGuildLink", name: serviceName, serviceId, terms: {} },
        overrides: [
          {
            id: "expressLocalRate",
            name: "Express local rate",
            variantId,
            terms: { price: price(10) },
          },
          {
            id: "overnightLocal12",
            name: "Overnight local rate",
            variantId: spareVariantId,
            terms: { price: price(12) },
          },
        ],
      },
    ],
  });
}

function actions(pane) {
  return pane.locator(".invoices-catalog-detail .invoices-detail-heading .invoices-card-actions");
}

async function confirm(gm, title, action = "Delete") {
  const dialog = gm.getByRole("dialog", { name: title });
  await dialog.getByRole("button", { name: action, exact: true }).click();
  await expect(dialog).toBeHidden();
}

async function checkServiceActions(ledger, gm, info) {
  await ledger.getByRole("button", { name: "Services", exact: true }).click();
  await ledger.getByRole("button", { name: new RegExp(`^${serviceName} \\(`) }).click();
  const header = actions(ledger);
  const start = header.getByRole("button", { name: `Start transaction for ${serviceName}` });
  const edit = header.getByRole("button", { name: `Edit ${serviceName}` });
  const remove = header.getByRole("button", { name: `Delete ${serviceName}` });
  for (const action of [start, edit, remove]) {
    await expect(action).toHaveCSS("width", "44px");
    await expect(action).toHaveCSS("height", "44px");
  }
  await start.focus();
  await start.press("Tab");
  await expect(edit).toBeFocused();
  await edit.press("Tab");
  await expect(remove).toBeFocused();
  await expect(remove).toHaveCSS("outline-width", "2px");
  await edit.hover();
  await expect(gm.locator("#tooltip")).toHaveText("Edit");
  await remove.press("Enter");
  await confirm(gm, "Delete service?", "Cancel");
  await expect(remove).toBeFocused();
  await edit.click();
  await ledger.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(edit).toBeFocused();
  await captureManagerUI(gm, info, "catalog-detail-actions-desktop");
}

async function checkNarrowLayout(linked, gm, info) {
  await gm.setViewportSize({ width: 420, height: 800 });
  const row = linked.locator(".invoices-linked-service").first();
  expect(await row.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  await captureManagerUI(gm, info, "place-detail-actions-narrow");
}

async function checkPlaceRemoval(ledger, gm, info) {
  await ledger.getByRole("button", { name: "Places", exact: true }).click();
  await ledger.getByRole("button", { name: /^Guild Hall \(/ }).click();
  const linked = ledger.locator(".invoices-place-service-group");
  await capturePlaceDetail(linked, gm, info);
  await checkNarrowLayout(linked, gm, info);
  await expect(linked.getByText("2 variations with overrides")).toBeVisible();
  await expect(linked.locator("[data-catalog-edit-inline], [data-catalog-delete]")).toHaveCount(0);
  await actions(ledger).getByRole("button", { name: "Edit Guild Hall" }).press("Enter");
  const form = ledger.getByRole("form", { name: "Edit Place" });
  await form.locator("[data-place-disclosure]").click();
  await form.getByRole("button", { name: "Reset override for Express", exact: true }).click();
  await confirm(gm, "Reset override?", "Reset override");
  await form.getByRole("button", { name: `Delete ${serviceName}`, exact: true }).click();
  await confirm(gm, "Delete service link?");
  await form.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(ledger.getByText("No services are linked to this place.")).toBeVisible();
  await expect(actions(ledger).getByRole("button", { name: "Edit Guild Hall" })).toBeFocused();
}

async function removeVariationAndRoots(ledger, gm) {
  await ledger.getByRole("button", { name: "Services", exact: true }).click();
  await ledger.getByRole("button", { name: new RegExp(`^${serviceName} \\(`) }).click();
  await ledger.getByRole("button", { name: "Express", exact: true }).click();
  await actions(ledger).getByRole("button", { name: "Delete Express" }).click();
  await confirm(gm, "Delete variation?");
  await expect(ledger.getByRole("heading", { name: serviceName, exact: true })).toBeFocused();
  await expect(ledger.getByRole("button", { name: "Express", exact: true })).toHaveCount(0);
  await expect(ledger.getByRole("button", { name: "Overnight", exact: true })).toBeVisible();
  await actions(ledger)
    .getByRole("button", { name: `Delete ${serviceName}` })
    .click();
  await confirm(gm, "Delete service?", "Delete service");
  await expect(ledger.getByRole("button", { name: "New Service", exact: true })).toBeFocused();
  await ledger.getByRole("button", { name: "Places", exact: true }).click();
  await actions(ledger).getByRole("button", { name: "Delete Guild Hall" }).click();
  await confirm(gm, "Delete place?", "Delete place");
  await expect(ledger.getByRole("button", { name: "New Place", exact: true })).toBeFocused();
}

test("INV-U10 GM catalog detail actions edit, cancel and delete their intended records", async ({
  world,
}, info) => {
  test.setTimeout(90_000);
  const { gm } = world;
  await seedCatalog(gm);
  const ledger = await openManager(gm);
  await checkServiceActions(ledger, gm, info);
  await checkPlaceRemoval(ledger, gm, info);
  await gm.setViewportSize({ width: 1440, height: 1000 });
  await gm.reload();
  await gm.waitForFunction(() => game.ready && game.modules.get("adventurers-ledger")?.api);
  const reopened = await openManager(gm);
  await reopened.getByRole("button", { name: "Places", exact: true }).click();
  await reopened.getByRole("button", { name: /^Guild Hall \(/ }).click();
  await expect(reopened.getByText("No services are linked to this place.")).toBeVisible();
  await removeVariationAndRoots(reopened, gm);
});
