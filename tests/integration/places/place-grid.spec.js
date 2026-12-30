import { dragWithHeader } from "../helpers/drag-header.js";
import {
  openManager,
  captureManagerUI,
  dismissResolutionWarnings,
  previewDrop,
} from "../helpers/manager.js";
import { matchPaneWidth } from "../helpers/place-detail.js";
import { catalogRecord } from "../helpers/service-list.js";
import { expect, test } from "../helpers/world.js";

async function panes(gm) {
  const ledger = await openManager(gm);
  const layouts = ledger.getByLabel("Layouts", { exact: true });
  await layouts.click();
  await ledger.getByRole("button", { name: "Two columns" }).click();
  await ledger.getByLabel("Pane 1 destination").locator('[value="catalog"]').click();
  await ledger.getByLabel("Pane 2 destination").locator('[value="places"]').click();
  return ledger;
}

test("INV-U11 attach a service from the grid and retain the saved place", async ({
  world,
}, info) => {
  const { gm } = world;
  const service = "Guild courier delivery";
  const place = "Wayfarer’s Shrine";
  await seedGrid(gm, place, service);
  const ledger = await panes(gm);
  const target = ledger.locator("[data-place-card]:visible").filter({ hasText: place });
  const grip = ledger
    .locator("[data-service-card]:visible")
    .filter({ hasText: service })
    .locator("[data-catalog-drag]");
  await matchPaneWidth(ledger.locator("[data-manager-panel=places]:visible"), gm, 484, 2);
  await rejectJournal(target, gm);
  await expect(target.locator("img")).toHaveAttribute("src", "icons/svg/castle.svg");
  await attachFromGrid(gm, grip, target, service, place, info);
  await gm.reload();
  await gm.waitForFunction(() => game.ready && canvas.ready);
  await dismissResolutionWarnings(gm);
  await panes(gm);
  await expect(target).toContainText("1 linked service");
  await expect(target).not.toContainText(service);
  await captureManagerUI(gm, info, "place-grid-saved");
});

async function attachFromGrid(gm, grip, target, service, place, info) {
  const dialog = gm.getByRole("dialog", { name: "Attach service" });
  await previewDrop(gm, grip, target, info, {
    message: "Drop to attach " + service,
    evidence: "place-grid-hover",
    status: target.locator("[data-category-drop-status]"),
  });
  await expect(dialog).toContainText("Attach " + service + " to " + place + "?");
  await dialog.press("Escape");
  await expect(target.locator("[data-catalog-detail]")).toBeFocused();
  await dragWithHeader(grip, target);
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(target.locator("[data-catalog-detail]")).toBeFocused();
  await expect(target).toContainText("0 linked services");
  await grip.dragTo(target);
  await captureManagerUI(gm, info, "place-grid-confirm");
  await dialog.getByRole("button", { name: "Attach service", exact: true }).click();
  await expect(target).toContainText("1 linked service");
  await grip.dragTo(target);
  await expect(dialog).toHaveCount(0);
}

async function seedGrid(gm, place, service) {
  await catalogRecord(gm, { kind: "place", name: place });
  await catalogRecord(gm, {
    kind: "service",
    name: service,
    parameters: [],
    terms: { source: { type: "text", text: "Deliver a parcel." }, price: [] },
  });
}

async function rejectJournal(target, gm) {
  const data = await gm.evaluateHandle(() => {
    const transfer = new DataTransfer();
    transfer.setData(
      "text/plain",
      JSON.stringify({ type: "JournalEntry", uuid: "JournalEntry.unknown" }),
    );
    return transfer;
  });
  await target.dispatchEvent("dragover", { dataTransfer: data });
  await expect(target).not.toHaveClass(/invoices-valid-drop/);
  await target.dispatchEvent("drop", { dataTransfer: data });
  await expect(gm.getByRole("dialog", { name: "Attach service" })).toHaveCount(0);
  await data.dispose();
}
