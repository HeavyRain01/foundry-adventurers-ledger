import { sizeComposePane } from "./helpers/compose-pane.js";
import { seedActor } from "./helpers/invoice.js";
import { expect, test } from "./helpers/world.js";

async function resize(app, width) {
  await sizeComposePane(app, width);
}

async function capture(app, info, name) {
  const path = info.outputPath(name + ".png");
  await app.locator("[data-transaction]").screenshot({ path });
  await info.attach(name, { path, contentType: "image/png" });
}

async function checkWide(app, width) {
  const groups = await app
    .locator(".invoices-transaction__settings .invoices-form-group")
    .evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().top));
  expect(groups).toHaveLength(7);
  const [quote, delivery, schedule, ...recipients] = groups;
  expect(delivery).toBeCloseTo(quote, 0);
  expect(schedule).toBeCloseTo(quote, 0);
  expect(recipients[1]).toBeGreaterThan(schedule);
  if (width === 1360) expect(recipients[0]).toBeCloseTo(recipients[1], 0);
  else expect(recipients[0]).toBeCloseTo(schedule, 0);
}

test("recipient toolbar groups list actions and wraps at narrow pane widths", async ({
  world,
}, info) => {
  const { gm } = world;
  await seedActor(gm);
  await gm.setViewportSize({ width: 1600, height: 1024 });
  await gm.evaluate(async () => {
    await game.modules.get("adventurers-ledger").api.openComposer();
  });
  const app = gm.locator('[data-manager-panel="compose"]');
  const toolbar = app.locator(".invoices-recipient-toolbar");
  await resize(app, 1360);
  await app.locator("[data-recipient-pair]").first().check();
  const lists = toolbar.getByRole("combobox", { name: "Recipients lists" });
  await expect(lists.locator("option:checked")).toHaveText("Choose list");
  await expect(lists).toHaveCSS("width", "147px");
  await checkWide(app, 1360);
  await capture(app, info, "toolbar-wide");
  await resize(app, 326);
  expect(
    (await app.locator(".invoices-transaction__settings").boundingBox()).height,
  ).toBeGreaterThan(240);
  await capture(app, info, "toolbar-narrow");
  await resize(app, 1440);
  await checkSelectedList(app, toolbar, info);
});

async function checkSelectedList(app, toolbar, info) {
  const entry = app.locator(".invoices-recipient-card").first();
  const position = await entry.boundingBox();
  const save = toolbar.getByRole("button", { name: "Save recipient list…" });
  expect(await save.boundingBox()).toMatchObject({ width: 44, height: 44 });
  await expect(save.locator(".fa-floppy-disk")).toBeVisible();
  await save.hover();
  await expect(app.page().locator("#tooltip")).toContainText("Save recipient list");
  await save.press("Enter");
  await expect(app.getByLabel("List name")).toBeFocused();
  await app.getByLabel("List name").fill("Friday party");
  await app.locator("[data-list-save]").click();
  await expect(toolbar.locator("[data-list-edit]")).toBeVisible();
  await checkWide(app, 1440);
  expect(await entry.boundingBox()).toEqual(position);
  await capture(app, info, "toolbar-saved-list");
  await resize(app, 322);
  expect(await toolbar.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThan(2);
}
