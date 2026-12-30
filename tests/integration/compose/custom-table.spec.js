import { dropCatalogDocument } from "../helpers/catalog.js";
import { sizeComposePane } from "../helpers/compose-pane.js";
import { changeNote, seedDeliveryTable } from "../helpers/delivery-table.js";
import {
  compose,
  openOneOff,
  saved,
  seedActor,
  sendOneOff,
  setCustomDescription,
} from "../helpers/invoice.js";
import { transactionReview } from "../helpers/review.js";
import { readInvoices } from "../helpers/issuance.js";
import { expect, test } from "../helpers/world.js";

test("Custom quote shows a placeholder for an empty description", async ({ world }, info) => {
  await seedActor(world.gm);
  const form = await openOneOff(world.gm);
  const preview = form.locator("[data-description-saved]");
  await sizeComposePane(form, 1060);
  await expect(preview).toHaveText("--no description--");
  await expect(form.locator("[data-custom-table-hint]")).toBeHidden();
  await checkCardAlignment(form, "[data-drop-prompt]");
  await form.locator(".invoices-transaction-details").screenshot({
    path: info.outputPath("custom-empty.png"),
  });
  await form.getByRole("button", { name: "Edit description" }).click();
  await expect(form.locator("[contenteditable=true]")).toHaveText("");
  await expect(form.locator("[data-custom-table-hint]")).toBeHidden();
  await form.getByRole("button", { name: "Cancel", exact: true }).click();
  await setCustomDescription(form, "Passage");
  await expect(preview).toHaveText("Passage");
  await setCustomDescription(form, "");
  await expect(preview).toHaveText("--no description--");
  await expect(form.locator("textarea[name=description]")).toHaveValue("");
});

test("Custom Quote drops a RollTable, renders every alias and sends the reviewed draw", async ({
  world,
}, info) => {
  const { gm } = world;
  const { actorId } = await seedActor(gm);
  const id = await seedDeliveryTable(gm);
  const form = await compose(gm, {
    actorId,
    description: "Password: {{rollTable}} / {{rollTable}}",
    amount: 1,
  });
  const preview = form.locator("[data-description-saved]");
  const review = form.getByRole("button", { name: "Review transaction" });
  await review.click();
  await expect(form.locator("[data-custom-result]")).toContainText("Drop a RollTable");
  const slot = form.locator("[data-custom-table-slot]");
  await checkTableDrop(slot, id);
  await expect(preview).toHaveText("Password: Use the gate / Use the gate");
  await checkEditing(form, info);
  await verifyFormattedDraw(form, info, id, actorId);
});

async function verifyFormattedDraw(form, info, id, actorId) {
  const gm = form.page();
  const slot = form.locator("[data-custom-table-slot]");
  const preview = form.locator("[data-description-saved]");
  await changeNote(gm, id, "<p>Use the <em>stairs</em></p>");
  await slot.getByRole("button", { name: "Reroll description" }).press("Enter");
  const expected = "Password: Use the stairs / Use the stairs";
  await expect(preview).toHaveText(expected);
  await expect(preview.locator("em")).toHaveText(["stairs", "stairs"]);
  await captureLayouts(form, info);
  await form.getByRole("button", { name: "Review transaction" }).click();
  await expect(transactionReview(form).locator(".invoices-rich-description em")).toHaveText([
    "stairs",
    "stairs",
  ]);
  await changeNote(gm, id, "<p>Use the river</p>");
  await sendOneOff(form);
  expect((await saved(gm, actorId, expected)).id).toBeTruthy();
  expect((await readInvoices(gm))[0].snapshot.description).toContain(
    "Use the <em>stairs</em> / Use the <em>stairs</em>",
  );
}

test("Custom quote preserves a list between two parts of a rich paragraph", async ({ world }) => {
  const { gm } = world;
  const { actorId } = await seedActor(gm);
  const id = await seedDeliveryTable(gm);
  await changeNote(gm, id, "<ul><li>Seal the <strong>parcel</strong></li><li>Deliver it</li></ul>");
  const form = await compose(gm, { actorId, description: "", amount: 1 });
  await dropCatalogDocument(form.locator("[data-custom-table-slot]"), "RollTable." + id);
  await form.getByRole("button", { name: "Edit description" }).click();
  const editor = form.locator("[data-description-editing] [contenteditable=true]");
  await editor.fill("Before {{rollTable}} after");
  await editor.press("End");
  await editor.press("Enter");
  await gm.keyboard.insertText("End");
  await form.getByRole("button", { name: "Save description" }).click();
  const description = form.locator("[data-description-saved] .invoices-rich-description");
  await expect(description.locator(":scope > p")).toHaveText(["Before", "after", "End"]);
  await expect(description.locator(":scope > ul > li")).toHaveText([
    "Seal the parcel",
    "Deliver it",
  ]);
  await form.getByRole("button", { name: "Review transaction" }).click();
  await expect(transactionReview(form).locator(".invoices-rich-description li strong")).toHaveText(
    "parcel",
  );
  await sendOneOff(form);
  const [invoice] = await readInvoices(gm);
  expect(invoice.snapshot.description).toContain("<ul><li>Seal the <strong>parcel</strong></li>");
});

async function checkEditing(form, info) {
  await form.getByRole("button", { name: "Edit description" }).click();
  const editor = form.locator("[data-description-editing]");
  await expect(editor.locator("[contenteditable=true]")).toContainText("{{rollTable}}");
  expect(await editor.locator("menu button").count()).toBeGreaterThan(10);
  await editor.screenshot({ path: info.outputPath("custom-native-editor.png") });
  await editor.locator("[contenteditable=true]").fill("discard this");
  const hint = form.locator("[data-custom-table-hint]");
  await expect(hint).toBeVisible();
  await editor.locator("[contenteditable=true]").fill("{{rollTable}}");
  await expect(hint).toBeHidden();
  await editor.locator("[contenteditable=true]").fill("{{rolltable}}");
  await expect(hint).toBeVisible();
  await editor.getByRole("button", { name: "Cancel" }).click();
  await expect(hint).toBeHidden();
}

async function captureLayouts(form, info) {
  await sizeComposePane(form, 1060);
  await checkCardAlignment(form, "[data-quote-table]");
  await form
    .locator(".invoices-transaction-details")
    .screenshot({ path: info.outputPath("custom-table-wide.png") });
  await sizeComposePane(form, 326);
  await form
    .locator(".invoices-transaction-details")
    .screenshot({ path: info.outputPath("custom-table-narrow.png") });
}

async function checkCardAlignment(form, tableSelector) {
  const table = form.locator(tableSelector);
  const description = form.locator("[data-quote-description]");
  const tableBox = await table.boundingBox();
  const descriptionBox = await description.boundingBox();
  expect(descriptionBox.y).toBeCloseTo(tableBox.y, 0);
  expect(descriptionBox.height).toBeCloseTo(tableBox.height, 0);
  if (await table.locator("strong").count()) {
    const title = await table.locator("strong").boundingBox();
    const label = await description.locator("header strong").boundingBox();
    expect(label.y).toBeCloseTo(title.y, 0);
  }
}

async function checkTableDrop(slot, tableId) {
  const hint = slot.page().locator("[data-custom-table-hint]:visible");
  await expect(hint).toHaveCount(0);
  await expect(slot.getByRole("combobox")).toHaveCount(0);
  await dropCatalogDocument(slot, "RollTable." + tableId);
  await expect(slot.locator("[data-table-draw]")).toBeEnabled();
  await expect(hint).toHaveCount(0);
  await slot.getByRole("button", { name: "Remove RollTable" }).click();
  await expect(slot.getByText("Drop a RollTable", { exact: true })).toBeVisible();
  await expect(hint).toHaveCount(0);
  await dropCatalogDocument(slot, "RollTable." + tableId);
}
