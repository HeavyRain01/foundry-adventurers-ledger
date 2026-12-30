import { openLedger } from "../helpers/manager.js";
import { catalogRecord } from "../helpers/service-list.js";
import { seedActor } from "../helpers/invoice.js";
import { expect, test } from "../helpers/world.js";
import { matchPaneWidth } from "../helpers/place-detail.js";

async function oldLayout(page) {
  await page.evaluate(() => {
    const layout = {
      columns: 2,
      panes: ["catalog", "catalog-secondary", "history"],
      widths: [1, 1, 1],
      collapsed: false,
    };
    return game.user.setFlag("adventurers-ledger", "workspaceLayouts", {
      layout,
      selected: "Compare",
      saved: [{ name: "Compare", layout }],
    });
  });
}
const pagePanes = (app, page) => app.locator('[data-manager-panel="' + page + '"]:visible');
async function chooseBoth(app, page) {
  for (const index of [1, 2])
    await app
      .getByLabel("Pane " + index + " destination")
      .locator('[value="' + page + '"]')
      .click();
  await expect(pagePanes(app, page)).toHaveCount(2);
}
async function checkServices(gm, app, info) {
  const panes = pagePanes(app, "catalog");
  await expect(panes).toHaveCount(2);
  await matchPaneWidth(panes.first(), gm, 500, 2);
  await panes.first().getByRole("searchbox").fill("Courier");
  await expect(panes.last().getByRole("searchbox")).toHaveValue("");
  await app.screenshot({
    style: "#notifications { visibility: hidden; }",
    path: info.outputPath("services-two-panes.png"),
  });
  await gm.setViewportSize({ width: 526, height: 900 });
  await matchPaneWidth(pagePanes(app, "catalog"), gm, 500);
  const switcher = app.locator(".invoices-narrow-panes");
  await switcher.getByRole("button", { name: "Services · Pane 2" }).press("Enter");
  await expect(pagePanes(app, "catalog").getByRole("searchbox")).toHaveValue("");
  await switcher.getByRole("button", { name: "Services · Pane 1" }).press("Enter");
  await expect(pagePanes(app, "catalog").getByRole("searchbox")).toHaveValue("Courier");
  await app.screenshot({
    style: "#notifications { visibility: hidden; }",
    path: info.outputPath("services-narrow.png"),
  });
  await gm.setViewportSize({ width: 1440, height: 1000 });
}
async function composeDrafts(app) {
  await chooseBoth(app, "compose");
  const forms = pagePanes(app, "compose").locator("[name=title]");
  await forms.nth(0).fill("Left draft");
  await forms.nth(1).fill("Right draft");
  const panes = pagePanes(app, "compose");
  await panes.first().locator("[data-compose-view=guided]").press("ArrowRight");
  await expect(panes.first().locator("[data-compose-view=full]")).toBeChecked();
  await expect(panes.last().locator("[data-compose-view=guided]")).toBeChecked();
  await expect(forms.first()).toHaveValue("Left draft");
  await app.getByRole("button", { name: "Swap pane 1 with next pane", exact: true }).click();
  await expect(
    app.locator('[data-manager-panel="compose"][style*="grid-column: 1"] [name=title]'),
  ).toHaveValue("Right draft");
}
test("GM reopens legacy paired Services and selects every GM page twice", async ({
  world,
}, info) => {
  const gm = world.gm;
  await seedActor(gm);
  await catalogRecord(gm, { kind: "service", name: "Guild courier delivery" });
  await catalogRecord(gm, { kind: "service", name: "Stable hire" });
  await oldLayout(gm);
  const app = await openLedger(gm);
  await app.getByLabel("Layouts", { exact: true }).click();
  await app.getByRole("button", { name: "Compare", exact: true }).click();
  await checkServices(gm, app, info);
  await composeDrafts(app);
  for (const page of ["places", "categories", "series", "history", "statistics", "currencies"])
    await chooseBoth(app, page);
  const panes = pagePanes(app, "currencies");
  await panes.first().getByRole("button", { name: "New Currency" }).click();
  await expect(panes.last().getByRole("button", { name: "New Currency" })).toBeVisible();
  await app.getByLabel("Layouts", { exact: true }).click();
  await app.getByLabel("Layout name").fill("Currencies pair");
  await app.getByRole("button", { name: "Save layout", exact: true }).click();
  await app.getByRole("radio", { name: "Open Currencies pair on launch" }).check();
  await expect(app.locator("[data-workspace-picker]")).not.toHaveAttribute("aria-busy", "true");
  await gm.reload();
  await gm.waitForFunction(() => game.ready);
  await openLedger(gm);
  await expect(panes).toHaveCount(2);
});
