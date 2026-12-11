import { selectEntry } from "./helpers/catalog-choice.js";
import { openComposePane } from "./helpers/compose-pane.js";
import { changeNote, seedDeliveryTable } from "./helpers/delivery-table.js";
import { seedActor } from "./helpers/invoice.js";
import { openManager } from "./helpers/manager.js";
import { replaceOverrideTable } from "./helpers/override-table.js";
import { matchPaneWidth } from "./helpers/place-detail.js";
import { catalogRecord } from "./helpers/service-list.js";
import { expect, test } from "./helpers/world.js";

async function seedMeal(gm) {
  const first = await seedDeliveryTable(gm);
  const second = await seedDeliveryTable(gm);
  await changeNote(gm, second, "<p>Truffle broth</p>");
  const choice = (option) => ({ name: "cut", type: "choice", options: [option] });
  const table = (tableId) => ({ name: "menu", type: "rollTable", tableId });
  const serviceId = await catalogRecord(gm, {
    kind: "service",
    name: "Dinner",
    parameters: [choice("Basic"), table(first)],
    terms: { source: { type: "text", text: "{{cut}} · {{menu}}" }, price: [] },
  });
  await catalogRecord(gm, {
    kind: "variant",
    name: "Feast",
    serviceId,
    terms: { inputs: [choice("Seasonal")] },
  });
  await seedHall(gm, serviceId, [choice("Prime"), table(second)]);
}

async function seedHall(gm, serviceId, inputs) {
  await catalogRecord(gm, {
    kind: "place",
    name: "Marble Hall",
    version: 4,
    links: [
      {
        attachment: {
          id: "marbleDinnerLink",
          name: "Dinner",
          serviceId,
          terms: { inputs },
        },
        overrides: [],
      },
    ],
  });
}

test("A place quote keeps the local meal choices and table when the GM selects a variation", async ({
  world,
}, info) => {
  const { gm } = world;
  await seedActor(gm);
  await seedMeal(gm);
  const pane = await openComposePane(gm);
  await pane.getByRole("radio", { name: "Service quote" }).check();
  await selectEntry(pane, "Service", /^Dinner/);
  await selectEntry(pane, "Variant", /^Feast/);
  const choice = pane.locator('[name="input.cut"]');
  await expect(choice.locator("option").last()).toHaveText("Seasonal");
  await selectEntry(pane, "Place", /^Marble Hall/);
  await expect(choice.locator("option").last()).toHaveText("Prime");
  await choice.selectOption("Prime");
  await expect(pane.locator("[data-description-saved]")).toContainText("Prime · Truffle broth");
  await pane
    .locator("[data-quote-description]")
    .screenshot({ path: info.outputPath("place-quote.png") });
});

async function captureLocalVariation(pane, gm, info) {
  await matchPaneWidth(pane.locator(".invoices-service-card-profile"), gm, 412);
  await gm
    .locator("#notifications .notification")
    .filter({ hasText: /resolution/i })
    .evaluateAll((notes) => notes.forEach((note) => note.click()));
  await pane
    .locator(".invoices-service-card-profile")
    .screenshot({ path: info.outputPath("local-variation.png") });
}

test("The local variation opens under its place and edits the place draft", async ({
  world,
}, info) => {
  const { gm } = world;
  await seedMeal(gm);
  const ledger = await openManager(gm);
  await ledger.getByRole("button", { name: "Places", exact: true }).click();
  const pane = ledger.locator('[data-manager-panel="places"]');
  await pane.locator("[data-place-card] [data-catalog-detail]").click();
  await pane.locator(".invoices-place-detail [data-catalog-detail].invoices-summary-link").click();
  await pane.getByRole("button", { name: "Feast", exact: true }).click();
  await expect(pane.locator("nav[aria-label]")).toContainText("Marble Hall");
  await expect(pane.locator(".invoices-catalog-inputs")).toContainText("Prime");
  await captureLocalVariation(pane, gm, info);
  await pane.getByRole("button", { name: "Edit Feast", exact: true }).click();
  await editLocalInputs(pane, info);
  await pane.locator("[data-variation-apply]").click();
  await expect(pane.locator("[data-variation-editor] .invoices-catalog-inputs")).toContainText(
    "Roast, Stew",
  );
  await pane.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(pane.getByRole("form", { name: "Edit Place" })).toHaveCount(0);
  await expect(pane.locator(".invoices-catalog-inputs")).toContainText("Roast, Stew");
  await expect(pane.locator(".invoices-catalog-inputs")).toContainText("Express delivery notes");
  await pane.getByRole("button", { name: "Marble Hall", exact: true }).press("Enter");
  await expect(pane.locator(".invoices-place-detail")).toBeVisible();
  await checkSavedTable(pane);
});

async function editLocalInputs(pane, info) {
  await expect(pane.locator(".invoices-variation-editor nav button")).toHaveText([
    "Places",
    "Marble Hall",
    "Dinner",
    "Feast",
  ]);
  await expect(pane.locator(".invoices-variation-editor [aria-current=page]")).toHaveText(
    "Edit Variation Override",
  );
  const override = pane.locator('[data-override-input="cut"]');
  await override.getByRole("checkbox").check();
  await override.locator("[data-input-value]").fill("Roast, Stew");
  await override.screenshot({ path: info.outputPath("override-choice.png") });
  await replaceOverrideTable(pane, info, "place");
}

async function checkSavedTable(pane) {
  await pane.locator(".invoices-place-detail .invoices-summary-link").click();
  await pane.getByRole("button", { name: "Feast", exact: true }).click();
  await pane.getByRole("button", { name: "Edit Feast", exact: true }).press("Enter");
  const override = pane.locator('[data-override-input="menu"]');
  await expect(override.getByRole("checkbox")).toBeChecked();
  await expect(override.locator("[data-drop-prompt]")).toHaveText("Express delivery notes");
}
