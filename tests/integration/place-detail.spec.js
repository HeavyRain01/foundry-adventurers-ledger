import { dropCatalogDocument } from "./helpers/catalog.js";
import { capturePlaceDetail, matchPaneWidth } from "./helpers/place-detail.js";
import { openManager } from "./helpers/manager.js";
import { catalogRecord } from "./helpers/service-list.js";
import { expect, test } from "./helpers/world.js";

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
  await expect(rows.locator("img")).toHaveCount(2);
  await expect(rows.first().getByText("Inherits all terms")).toBeVisible();
  await detail.getByRole("button", { name, exact: true }).press("Enter");
  await expect(rows.last().getByText("Overrides Price")).toBeVisible();
  await expect(rows.getByRole("button")).toHaveCount(4);
  await expect(detail.getByRole("button", { name: "Link service" })).toHaveCount(0);
  await capturePlaceDetail(detail, gm, info, "place-detail-board-example-594px");
  await checkOverrideColumns(ledger, gm, info);
});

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

async function checkOverrideColumns(ledger, gm, info) {
  await openPlaceOverride(ledger, gm, info);
  const editor = ledger.locator(".invoices-variation-editor");
  await matchPaneWidth(editor, gm, 960);
  await editor.screenshot({ path: info.outputPath("place-override-960.png") });
  const modes = editor.locator("[data-variation-mode]");
  const tops = await modes.evaluateAll((controls) =>
    controls.map((control) => Math.round(control.closest("label").getBoundingClientRect().top)),
  );
  expect(tops[2]).toBeGreaterThan(tops[1]);
  await modes.first().selectOption("custom");
  await expect(editor.locator("[data-invoice-description] [contenteditable=true]")).toBeVisible();
  await expect(editor.locator("[name=sourceType]")).toHaveCount(0);
  await checkTermTargets(editor, gm);
  await verifyOverrideLayout(editor);
  const item = editor.locator("[data-catalog-price-lines] > div").last();
  await expect(item.getByText("Courier Seal")).toBeVisible();
  await expect(item.getByRole("spinbutton")).toHaveValue("1");
  await info.attach("place-override-960px", {
    body: await editor.screenshot(),
    contentType: "image/png",
  });
  await item.getByRole("button", { name: "Remove Courier Seal" }).click();
  await matchPaneWidth(editor, gm, 348);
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
  await price.press("Enter");
  const picker = gm.getByRole("dialog", { name: "Choose item to charge" });
  await picker.getByRole("combobox").selectOption({ label: "Courier Seal" });
  await picker.getByRole("button", { name: "Choose item", exact: true }).click();
  await expect(price).toBeFocused();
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
  await expect(panels.locator(".hint")).toHaveText([
    "Enter a positive amount or @inputName to use a number input as the amount.",
    "Enter a positive quantity. Item counts use whole units.",
  ]);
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
  await form.screenshot({ path: info.outputPath("edit-place-800.png") });
  await form.getByRole("button", { name: "Edit Express delivery" }).click();
  await expect(form.locator(".invoices-catalog-inputs")).toContainText(
    "Inputs from Guild courier delivery",
  );
  await expect(form.locator(".invoices-catalog-inputs")).toContainText("@parcel");
}
