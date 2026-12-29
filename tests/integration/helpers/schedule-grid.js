import { paneBack } from "./pane-back.js";
import { capturePane } from "./history-pane.js";
import { expect } from "./world.js";

export async function capture(panel, width, info, state) {
  await panel.page().setViewportSize({ width: Math.max(1440, width + 450), height: 1200 });
  await panel.evaluate((p, w) => {
    p.style.boxSizing = "content-box";
    p.style.width = w + "px";
    p.style.minWidth = w + "px";
    p.style.padding = "0";
  }, width);
  if (state === "detail") await checkScheduleActions(panel, width, info);
  await panel
    .locator(state === "edit" ? "[data-transaction]" : ".invoices-schedules")
    .screenshot({ path: info.outputPath(state + "-" + width + ".png") });
}

async function checkScheduleActions(panel, width, info) {
  const actions = panel.locator(".invoices-schedules__actions");
  const issue = actions.getByRole("button", { name: "Issue now" });
  const edit = actions.getByRole("button", { name: "Edit schedule" });
  const cancel = actions.getByRole("button", { name: "Cancel schedule" });

  await expect(issue).toHaveCSS("background-color", "rgb(230, 196, 131)");
  await expect(edit).toHaveCSS("font-weight", "700");
  await expect(cancel).toHaveCSS("border-top-color", "rgb(181, 107, 112)");

  const boxes = await Promise.all([issue, edit, cancel].map((button) => button.boundingBox()));

  for (const box of boxes) {
    expect(box.height).toBeGreaterThanOrEqual(38);
    expect(box.y).toBe(boxes[0].y);
  }
  expect(await actions.evaluate((row) => row.scrollWidth <= row.clientWidth)).toBe(true);
  await actions.screenshot({ path: info.outputPath("schedule-actions-" + width + ".png") });
}

export async function seedManualCards(id) {
  const { createVault } = await import(
    "/modules/adventurers-ledger/scripts/infrastructure/persistence/invoice-vault.js"
  );
  const { issuanceRecords } = await import(
    "/modules/adventurers-ledger/scripts/infrastructure/persistence/foundry-issuance.js"
  );
  const records = issuanceRecords(createVault());
  const { quote, recipients, version } = await records.get("series", id);

  for (const [index, name] of [
    "Guild dues",
    "Caravan permits",
    "Courier retainer",
    "Bridge toll",
    "Winter lodging",
  ].entries()) {
    await records.create("series", { version, quote, recipients, name, days: index + 1 });
  }
}

export async function verifyGrid(panel, info) {
  const cards = panel.locator("[data-schedule-open]");

  await expect(cards).toHaveCount(6);
  for (const [width, columns] of [
    [412, 1],
    [828, 2],
    [1628, 4],
  ]) {
    await capture(panel, width, info, "grid");
    expect(
      await cards.evaluateAll(
        (nodes) =>
          new Set(nodes.map((node) => node.closest("article").getBoundingClientRect().left)).size,
      ),
    ).toBe(columns);
  }
}

export async function checkLinkedHistory(panel, gm, id) {
  await verifyVersions(panel, gm);

  const prior = panel.locator("[data-history-open]");

  await expect(prior).toHaveCount(2);
  await prior.first().click();

  const record = gm.locator('[data-manager-panel="history"] .invoices-history-record');

  await expect(record.getByRole("heading", { name: "Previous transactions" })).toHaveCount(0);
  await (await paneBack(record)).click();
  await expect(prior.first()).toBeFocused();
  await prior.first().click();
  await record.locator('[data-history-link="series:' + id + '"]').click();
  await expect(panel.getByRole("heading", { name: "Winter stabling" })).toBeVisible();

  const actor = panel.locator('[data-history-link^="uuid:Actor."]').first();
  const actorId = (await actor.getAttribute("data-history-link")).split(".")[1];

  await actor.click();
  await expect
    .poll(() => gm.evaluate((id) => game.actors.get(id).sheet.rendered, actorId))
    .toBe(true);
  await gm.evaluate((id) => game.actors.get(id).sheet.close(), actorId);
  await panel.locator('[data-history-link^="currency:"]').first().click();
  await gm.locator(".dialog").getByRole("button", { name: "Close", exact: true }).last().click();
}

export async function verifyIssuedOnce(panel, gm, app, info) {
  await panel.locator('[data-schedule-action="issue"]').click();
  await gm
    .locator(".dialog")
    .last()
    .getByRole("button", { name: "Issue now", exact: true })
    .click();
  await expect(panel.locator("[data-installment]")).toHaveCount(1);
  await expect(gm.getByRole("dialog", { name: "Issue now", exact: true })).toBeHidden();
  await capture(panel, 1628, info, "single-issued");
  await panel.locator("[data-card-collection]").click();
  await panel.locator('[data-schedule-filter="status"]').selectOption("all");
  await expect(panel.locator("[data-schedule-open]")).toHaveCount(0);
  await app.getByRole("button", { name: "History", exact: true }).click();
  await expect(app.locator('[data-manager-panel="history"] [data-history-open]')).toHaveCount(1);
}

export async function checkGroupedRecipients(panel, info) {
  await panel.getByLabel("Sort by").selectOption("real");

  const more = panel.locator("[data-history-roster]").first();

  await expect(more).toHaveText("+2");
  await expect(more.locator("xpath=ancestor::article[1]")).not.toContainText("4 of 4 delivered");
  await capturePane(panel, 828, info, "grouped-recipient-cards");
  await more.press("Enter");
  await expect(panel.locator("[data-history-delivery]")).toBeFocused();
  await expect(panel.locator("[data-history-recipient]")).toHaveCount(4);
  await (await paneBack(panel)).press("Enter");
  await expect(more).toBeFocused();
}

export async function openServiceCard(panel, info) {
  const service = panel.locator(".invoices-history-record-card__service [data-history-link]");

  await expect(service).toContainText("Courier");
  await expect(panel.locator(".invoices-history-record-card__recipients")).toContainText("Cora");
  await expect(panel).not.toContainText(/Modified price|Price changed/);
  await capture(panel, 1628, info, "service-recipient-card");
  await panel.locator("[data-schedule-open]").click();
  await expect(panel.locator(".invoices-linked-versions")).toHaveCount(0);
  await expect(panel.locator(".invoices-revision-history [data-revision='1']")).toHaveJSProperty(
    "open",
    false,
  );

  const link = panel.locator("dd [data-history-version]").filter({ hasText: "Courier" }).first();

  await expect(link).toContainText(/Courier.*v1/s);
  await expect(panel.locator(".invoices-revision-history")).toHaveJSProperty("open", false);
  await expect(panel.locator(".invoices-revision-history h3")).toContainText("1 version");
  await expect(
    panel.locator(".invoices-schedules__detail > .invoices-service-terms-status"),
  ).toHaveCount(0);
  await capture(panel, 412, info, "versioned-source");
  await capture(panel, 828, info, "versioned-source");
  await link.click();

  const version = panel.page().locator('[data-revision="1"]:visible');

  await expect(version.locator("summary")).toBeFocused();
  await (await paneBack(version)).click();
  await expect(link).toBeVisible();
  await expect(panel).not.toContainText(/Modified price|Price changed/);
}

export async function checkScheduleFilters(panel, info) {
  const block = panel.locator(".invoices-filter-block");
  const actor = block.getByRole("combobox", { name: "Actor", exact: true });
  const type = block.getByRole("combobox", { name: "Type", exact: true });
  const status = block.getByRole("combobox", { name: "Status", exact: true });
  const count = block.getByRole("status");

  await expect(count).toHaveText("2 schedules");
  await expect(actor.getByRole("option", { name: "Triss", exact: true })).toHaveCount(1);
  await actor.selectOption({ label: "Triss" });
  await expect(count).toHaveText("1 schedule");
  await expect(panel.locator("[data-schedule-open]")).toHaveText("Weekly caravan permits");
  await capturePane(panel, 1628, info, "actor-filter-wide");
  await capturePane(panel, 412, info, "actor-filter-narrow");
  await type.selectOption("once");
  await expect(count).toHaveText("0 schedules");
  await type.selectOption("recurring");
  await expect(count).toHaveText("1 schedule");
  await status.selectOption("cancelled");
  await expect(count).toHaveText("0 schedules");
  await actor.selectOption("");
  await expect(status).toHaveValue("cancelled");
  await expect(type).toHaveValue("recurring");
  await status.selectOption("active");
  await expect(count).toHaveText("2 schedules");
}

async function verifyVersions(panel, gm) {
  const revisions = await gm.evaluate(async () =>
    (await game.modules.get("adventurers-ledger").api.listInvoices()).map(
      (invoice) => invoice.snapshot.series.revision,
    ),
  );

  expect(revisions).toEqual([2, 2]);
  await expect(panel.locator(".invoices-revision-history [data-revision] summary")).toHaveText([
    /Version 2/,
    /Version 1/,
  ]);
  await expect(panel.locator("[data-installment] summary").first()).toContainText("Version 2");
}

export async function editService(panel) {
  await panel.getByRole("button", { name: "Edit schedule" }).click();
  await expect(panel.getByRole("radio", { name: "Schedule once" })).toBeDisabled();
  await expect(panel.getByLabel("parcel", { exact: true })).toHaveValue("2");
  await expect(panel.locator("[data-rewards] [data-currency-label=gp]")).toHaveValue("1");
  await expect(panel.locator("[data-catalog-prices] [data-currency-label=gp]")).toHaveValue("5");
  await expect(panel.locator("[data-reward-remove]")).toHaveCount(0);
  await panel.getByLabel("parcel", { exact: true }).fill("3");
  await panel.getByRole("button", { name: "Save and notify" }).click();
  await expect(panel.getByRole("button", { name: "Issue now" })).toBeVisible();
}
