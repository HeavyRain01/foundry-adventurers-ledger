import { expect } from "@playwright/test";
import { openCatalogSection } from "../helpers/catalog.js";
import { matchPaneWidth } from "../helpers/place-detail.js";

async function changePreset(ledger) {
  await openCatalogSection(ledger, "Places");
  const place = ledger.locator("[data-manager-panel=places]:visible");
  await place.locator("[data-catalog-edit-inline]").first().click();
  const form = place.getByRole("form", { name: "Edit Place" });
  await form.locator("[data-adjustment=rewards] [data-include-items]").check();
  await form.locator("[data-adjustment=price] [data-percent]").fill("25");
  await form.getByRole("button", { name: "Save changes" }).click();
  await expect(form).toHaveCount(0);
}

export async function refreshOverride(ledger, pane, info) {
  await matchPaneWidth(pane, pane.page(), 900);
  const title = pane.locator("[name=title]");
  await title.fill("Edited shipment");
  const rewards = pane.locator("[data-adjustment=rewards]");
  await rewards.locator("[data-percent]").fill("-75");
  await expect(rewards.locator("[data-include-items]")).not.toBeChecked();
  await pane.locator("[data-adjustment=price] [data-reset-percent]").click();
  await changePreset(ledger);
  await openCatalogSection(ledger, "Compose");
  const refresh = ledger.locator("[data-pane-controls][data-instance=compose] [data-pane-refresh]");
  await refresh.click();
  await expect(rewards.locator("[data-include-items]")).toBeChecked();
  await expect(rewards.locator("[data-percent]")).toHaveValue("−75%");
  await expect(rewards).toContainText("1 → 0");
  await expect(pane.locator("[data-adjustment=price] [data-percent]")).toHaveValue("+25%");
  await expect(title).toHaveValue("Edited shipment");
  await expect(refresh).toBeFocused();
  await pane.screenshot({ path: info.outputPath("refreshed.png") });
}
