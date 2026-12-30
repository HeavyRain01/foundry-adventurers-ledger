import { viewStatistics } from "../helpers/conversion.js";
import { closeLedger } from "../helpers/manager.js";
import { seedActor } from "../helpers/invoice.js";
import { openStatisticsPlayer, recordsFor, seedStatistics } from "../helpers/statistics.js";
import { expect, test } from "../helpers/world.js";
async function arrange(page) {
  const picker = page.locator(".invoices-layout-picker");
  await picker.locator("summary").click();
  await picker.getByRole("button", { name: "Arrange Statistics panels" }).click();
}
async function checkWidthShapes(view) {
  const controls = view.locator('[data-cell="timeline"] .invoices-panel-arrangement');
  const arrows = await controls.locator(".invoices-panel-arrangement__arrows").boundingBox();
  for (const name of ["Full width", "Half width"]) {
    const button = controls.getByRole("button", { name, exact: true });
    await expect(button).toHaveAttribute("title", name);
    await expect(button).toHaveText("");
    const box = await button.boundingBox();
    expect([box.width, box.height]).toEqual([arrows.width, arrows.height]);
  }
}
async function checkWidth(view, info) {
  const divider = view.getByRole("separator");
  await divider.press("ArrowRight");
  const initial = Number(await divider.getAttribute("aria-valuenow"));
  await divider.press("Enter");
  const form = view.getByRole("dialog");
  await form.getByRole("spinbutton").fill(String(initial - 8));
  const oldWidth = await form.getByRole("spinbutton").elementHandle();
  await view
    .page()
    .locator('[data-pane-controls][data-instance="statistics"] [data-pane-refresh]')
    .click();
  await expect.poll(() => oldWidth.evaluate((input) => input.isConnected)).toBe(false);
  await expect(form.getByRole("spinbutton")).toHaveValue(String(initial - 8));
  await form.screenshot({ path: info.outputPath("exact-width.png") });
  await form.getByRole("button", { name: "Apply" }).click();
  await expect(divider).toHaveAttribute("aria-valuenow", String(initial - 8));
  await expect(divider).toBeFocused();
}
async function checkTimeline(view, page) {
  const timeline = view.locator('[data-cell="timeline"]');
  await timeline.getByRole("button", { name: "Half width" }).click();
  await view.getByRole("separator").press("Home");
  await expect(view.locator("[data-timeline-plot]")).toHaveAttribute("data-timeline-plot", "week");
  const divider = view.getByRole("separator");
  const start = Number(await divider.getAttribute("aria-valuenow"));
  const box = await divider.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 16, box.y + box.height / 2, { steps: 4 });
  await page.mouse.up();
  await expect(divider).toHaveAttribute("aria-valuenow", String(start + 16));
  await timeline.getByRole("button", { name: "Full width" }).click();
  await expect(view.locator("[data-timeline-plot]")).toHaveAttribute("data-timeline-plot", "day");
  await view.locator('[data-layout-action="restore"]').click();
}
async function checkPanelDrop(view, page, info) {
  const source = view.locator('[data-cell="share"] [draggable]');
  const landing = view.locator(".invoices-panel-drop-preview__landing");
  const target = view.locator('[data-cell="breakdown"]');
  await source.scrollIntoViewIfNeeded();
  const start = await source.boundingBox();
  const end = await target.boundingBox();
  await page.mouse.move(start.x + 5, start.y + 10);
  await page.mouse.down();
  await page.mouse.move(end.x + end.width / 2, end.y + 40, { steps: 12 });
  await page.mouse.move(end.x + end.width / 2 + 1, end.y + 40);
  await expect(landing).toHaveAttribute("data-cell", "share");
  await expect(view.locator(".invoices-panel-drop-preview__ghost")).toBeVisible();
  await view.screenshot({ path: info.outputPath("drop-828.png") });
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(landing).toHaveCount(0);
  await expect(view.locator("[data-cell]").last()).toHaveAttribute("data-cell", "share");
  await source.dragTo(target);
  await expect(view.locator("[data-cell]").nth(2)).toHaveAttribute("data-cell", "share");
  await view.locator('[data-layout-action="restore"]').click();
}
async function checkPlayer(player, info) {
  const narrow = await viewStatistics(player, 412);
  await narrow.getByLabel("Rewards", { exact: true }).check();
  await narrow.locator('[data-stat="period"]').selectOption("day");
  await arrange(player);
  await expect(narrow.locator("[data-cell]").nth(2)).toHaveAttribute("data-cell", "breakdown");
  await expect(narrow.getByRole("separator")).toHaveCount(0);
  await player.setViewportSize({ width: 1440, height: 2250 });
  await expect(narrow.locator('[data-cell="share"] [data-arrange="left"]')).toBeDisabled();
  await narrow.screenshot({ path: info.outputPath("editor-412.png") });
  await moveAndSave(narrow, "up");
}
async function moveAndSave(view, direction = "left") {
  const first = view.locator("[data-cell]").first();
  const share = view.locator('[data-cell="share"]');
  await expect(first.getByRole("button", { name: "Move up" })).toBeDisabled();
  await expect(share.getByRole("button", { name: "Move right" })).toBeDisabled();
  await share
    .getByRole("button", { name: "Move " + direction })
    .press(direction === "up" ? "ArrowUp" : "ArrowLeft");
  await expect(share.locator(":focus")).toHaveCount(1);
  await expect(view.locator("[data-cell]").nth(2)).toHaveAttribute("data-cell", "share");
  await expect(first).toHaveAttribute("data-cell", "totals");
  await view.locator('[data-layout-action="save"]').click();
  await expect(view.locator("[data-layout-actions]")).toBeHidden();
}
test("10.7e saves personal layouts and stages restoration in desktop and narrow reports", async ({
  world,
}, info) => {
  const player = await openStatisticsPlayer(world.gm, world.open);
  const actor = await seedActor(world.gm);
  await world.gm.evaluate(seedStatistics, recordsFor(actor, 0));
  const view = await viewStatistics(world.gm, 828);
  await expect(view.locator("[data-cell]")).toHaveCount(4);
  await arrange(world.gm);
  await checkPanelDrop(view, world.gm, info);
  await checkTimeline(view, world.gm);
  await checkWidthShapes(view);
  await checkWidth(view, info);
  await view.screenshot({ path: info.outputPath("editor-828.png") });
  await moveAndSave(view);
  await closeLedger(world.gm);
  const reopened = await viewStatistics(world.gm, 828);
  await expect(reopened.locator("[data-cell]").nth(2)).toHaveAttribute("data-cell", "share");
  await arrange(world.gm);
  await reopened.locator('[data-layout-action="restore"]').click();
  await expect(reopened.locator("[data-cell]").nth(2)).toHaveAttribute("data-cell", "breakdown");
  await reopened.locator('[data-layout-action="cancel"]').click();
  await expect(reopened.locator("[data-cell]").nth(2)).toHaveAttribute("data-cell", "share");
  await checkPlayer(player, info);
});

async function splitPairs(view, rows, control) {
  await control("totals", "half").click();
  await control("timeline", "half").click();
  await expect(rows).toHaveCount(2);
  const source = view.locator('[data-cell="share"]');
  const bounds = await source.boundingBox();
  await source
    .locator("[draggable]")
    .dragTo(source, { targetPosition: { x: 32, y: bounds.height - 12 } });
  await expect(rows).toHaveCount(3);
  await control("share", "up").click();
  await expect(rows).toHaveCount(2);
  await control("share", "down").press("ArrowDown");
  await expect(rows).toHaveCount(3);
  await control("timeline", "down").click();
  await expect(rows).toHaveCount(4);
  await expect(control("share", "down")).toBeDisabled();
  await expect(view.locator('[data-arrange="half"][aria-pressed=true]')).toHaveCount(4);
}

test("half-width Statistics panels split into four rows and persist after reopening", async ({
  world,
}, info) => {
  const gm = world.gm;
  const actor = await seedActor(gm);
  await gm.evaluate(seedStatistics, recordsFor(actor, 0));
  const view = await viewStatistics(gm, 828);
  await arrange(gm);
  const control = (id, action) =>
    view.locator('[data-cell="' + id + '"] [data-arrange="' + action + '"]');
  const rows = view.locator("[data-report-grid] > .invoices-report-row");
  await gm.setViewportSize({ width: 1440, height: 2450 });
  await splitPairs(view, rows, control);
  await view.screenshot({ path: info.outputPath("four-rows-828.png") });
  await view.locator('[data-layout-action="save"]').click();
  await expect(view.locator("[data-layout-actions]")).toBeHidden();
  await closeLedger(gm);
  await viewStatistics(gm, 828);
  await expect(rows).toHaveCount(4);
  await arrange(gm);
  await control("share", "up").click();
  await expect(rows).toHaveCount(3);
  await view.locator('[data-layout-action="cancel"]').click();
  await expect(rows).toHaveCount(4);
});
