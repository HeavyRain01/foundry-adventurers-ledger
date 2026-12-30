import { checkToolbar } from "../helpers/description-toolbar.js";
import { dropCatalogDocument } from "../helpers/catalog.js";
import { captureEditor, capturePlaceDetail, matchPaneWidth } from "../helpers/place-detail.js";
import { openManager } from "../helpers/manager.js";
import { catalogRecord } from "../helpers/service-list.js";
import { expect, test } from "../helpers/world.js";

const gold = '["actor","system.currency.gp",null,null]';
const name = "Guild courier delivery";

function seedDocuments(gm) {
  return gm.evaluate(async () => {
    const [seal, receipt] = await game.items.documentClass.createDocuments([
      { name: "Courier Seal", type: "loot", img: "icons/svg/coins.svg" },
      { name: "Sealed Receipt", type: "loot", img: "icons/svg/book.svg" },
    ]);
    const journal = await game.journal.documentClass.create({ name: "Courier Guild Charter" });
    return { seal: seal.uuid, receipt: receipt.uuid, journalId: journal.id };
  });
}

async function seedTerms(gm) {
  const documents = await seedDocuments(gm);
  const item = sealTender(documents.seal);
  const serviceId = await catalogRecord(gm, {
    kind: "service",
    name,
    parameters: [{ name: "parcel", type: "number" }],
    terms: {
      price: [
        { tender: gold, parameter: "parcel" },
        { item, amount: 1, img: "icons/svg/coins.svg" },
      ],
      rewards: [
        { tenderId: gold, amount: 2 },
        { uuid: documents.receipt, amount: 1 },
      ],
    },
  });
  const variantId = await catalogRecord(gm, {
    kind: "variant",
    name: "Express delivery",
    serviceId,
    terms: {},
  });
  return { serviceId, variantId, journalId: documents.journalId };
}

test("INV-U12 View Place shows compact linked rows and identifies only the local variation", async ({
  world,
}, info) => {
  const { gm } = world;
  await seedPlace(gm);
  const ledger = await openManager(gm);
  await ledger.getByRole("button", { name: "Places", exact: true }).click();
  await ledger.locator("[data-place-card] [data-catalog-detail]").click();
  const detail = ledger.locator(".invoices-place-detail");
  await expect(detail.getByRole("button", { name: "Courier Guild Charter" })).toBeVisible();
  const rows = detail.locator(".invoices-linked-service");
  await expect(rows.locator("img")).toHaveCount(1);
  await expect(rows.getByText("1 variation with overrides")).toBeVisible();
  await expect(rows.getByRole("button")).toHaveCount(2);
  await detail.getByRole("button", { name, exact: true }).press("Enter");
  await checkServiceOverride(ledger, gm, info);
  await expect(detail.getByRole("button", { name: "Link service" })).toHaveCount(0);
  await capturePlaceDetail(detail, gm, info, "place-detail-board-example-594px");
  await checkOverrideColumns(ledger, gm, info);
});

async function checkServiceOverride(ledger, gm, info) {
  const profile = ledger.locator(".invoices-service-card-profile");
  await expect(profile.getByText("Overrides Price")).toBeVisible();
  await profile.locator("[data-catalog-edit-inline]").press("Enter");
  const editor = ledger.locator(".invoices-variation-editor");
  await expect(editor.locator("nav button")).toHaveText(["Places", "Courier Guild Hall", name]);
  await expect(editor.locator("[aria-current=page]")).toHaveText("Edit Service Override");
  await matchPaneWidth(editor, gm, 960);
  await editor.screenshot({ path: info.outputPath("service-override-960.png") });
  await editor.locator("[data-variation-cancel]").press("Enter");
  await expect(profile.locator("[data-catalog-edit-inline]")).toBeFocused();
  await profile.locator("[data-card-ancestor]").first().press("Enter");
}

async function seedPlace(gm) {
  const { serviceId, variantId, journalId } = await seedTerms(gm);
  await catalogRecord(gm, {
    version: 4,
    kind: "place",
    name: "Courier Guild Hall",
    journalId,
    description: "The city guild handles sealed deliveries and urgent dispatches.",
    links: [
      {
        attachment: { id: "guildCourierLink", serviceId, name, terms: {} },
        overrides: [
          {
            id: "expressLocalRate",
            variantId,
            name: "Express delivery",
            terms: { price: [{ tender: gold, amount: 3, parameter: "parcel" }] },
          },
        ],
      },
    ],
  });
}

function sealTender(uuid) {
  return {
    kind: "item",
    path: "system.quantity",
    label: "Courier Seal",
    match: { type: "source", value: uuid },
  };
}

async function modeTops(modes) {
  return modes.evaluateAll((controls) =>
    controls.map((control) => Math.round(control.closest("label").getBoundingClientRect().top)),
  );
}

async function checkOverrideColumns(ledger, gm, info) {
  await openPlaceOverride(ledger, gm, info);
  const editor = ledger.locator(".invoices-variation-editor");
  await matchPaneWidth(editor, gm, 960);
  await captureEditor(editor, info, "place-override-960.png");
  const modes = editor.locator("[data-variation-mode]");
  const tops = await modeTops(modes);
  expect(tops[2]).toBe(tops[1]);
  expect(tops[1]).toBeGreaterThan(tops[0]);
  await modes.first().selectOption("custom");
  await checkToolbar(editor.locator("[data-invoice-description]"));
  await expect(editor.locator("[name=sourceType]")).toHaveCount(0);
  await checkTermTargets(editor, gm);
  await verifyOverrideLayout(editor);
  const item = editor.locator("[data-catalog-price-lines] > div").last();
  await expect(item.getByText("Courier Seal")).toBeVisible();
  await expect(item.getByRole("textbox")).toHaveValue("1");
  await info.attach("place-override-960px", {
    body: await editor.screenshot(),
    contentType: "image/png",
  });
  await item.getByRole("button", { name: "Remove Courier Seal" }).click();
  await matchPaneWidth(editor, gm, 348);
  const narrow = await modeTops(modes);
  expect(narrow[2]).toBeGreaterThan(narrow[1]);
  await info.attach("place-override-348px", {
    body: await editor.screenshot(),
    contentType: "image/png",
  });
}

async function checkTermTargets(editor, gm) {
  await editor.locator("[data-variation-mode=rewards]").selectOption("custom");
  const price = editor.locator("[data-item-drop]");
  const rewards = editor.locator("[data-reward-drop]");
  await expect(editor.locator("section.invoices-term-editor:visible")).toHaveCount(2);
  await expect(editor.locator("[data-catalog-item-select]")).toHaveCount(0);
  await expect(editor.locator('[data-service-rewards] [data-currency-label="gp"]')).toHaveValue(
    "2",
  );
  await expect(editor.locator("[data-reward-lines]")).toContainText("Sealed Receipt");
  await dropCatalogDocument(
    price,
    await gm.evaluate(() => game.items.getName("Courier Seal").uuid),
  );
  const effect = await gm.evaluate(async () => {
    const source = game.items.getName("Courier Seal");
    const [document] = await source.createEmbeddedDocuments("ActiveEffect", [
      { name: "Guild blessing", type: "base" },
    ]);
    return document.uuid;
  });
  await dropCatalogDocument(price, effect);
  await expect(gm.locator("#notifications")).toContainText(/item/i);
  await expect(editor.locator("[data-catalog-price-lines] > div")).toHaveCount(1);
  await dropCatalogDocument(rewards, effect);
  await expect(editor.locator("[data-reward-lines]")).toContainText("Guild blessing");
}

async function verifyOverrideLayout(editor) {
  const panels = editor.locator(".invoices-term-editor");
  const hint =
    "Enter a positive amount or @inputName to use a Number input or Inline roll. Item counts use whole units.";
  await expect(panels.locator(".hint")).toHaveText([hint, hint]);
  await expect(panels.getByRole("button", { name: "Add currency" })).toHaveCount(0);
  await expect(editor.locator('[data-catalog-prices] [data-currency-label="gp"]')).toHaveValue(
    "@parcel",
  );
  const currencies = editor.locator("[data-catalog-prices] [data-currency-amount]");
  expect(await currencies.count()).toBeGreaterThan(1);
  await expect(editor.locator("[data-service-rewards] [data-currency-amount]")).toHaveCount(
    await currencies.count(),
  );
  await expect(panels.last()).toBeVisible();
}

async function openPlaceOverride(ledger, gm, info) {
  await ledger.getByRole("button", { name: "Edit Courier Guild Hall" }).click();
  await expect(
    ledger.locator("[data-place-service-row]").filter({ hasText: "@parcel" }),
  ).toHaveCount(0);
  await ledger.locator("[data-place-disclosure]").click();
  const form = ledger.getByRole("form", { name: "Edit Place" });
  await matchPaneWidth(form, gm, 800);
  await captureEditor(form, info, "edit-place-800.png");
  await form.getByRole("button", { name: "Edit Express delivery" }).click();
  const inputs = form.locator(".invoices-catalog-inputs");
  await expect(inputs).toContainText("Inputs from Guild courier delivery");
  await expect(inputs).toContainText("@parcel");
}
