import { setCustomDescription } from "./helpers/quote-description.js";
import { sizeComposePane } from "./helpers/compose-pane.js";
import { seedActor } from "./helpers/invoice.js";
import { seedServices } from "./helpers/service-list.js";
import { expect, test } from "./helpers/world.js";

async function layout(app, width, info, name) {
  await sizeComposePane(app, width);
  const terms = await app.locator("[data-transaction-source]").boundingBox();
  const toolbar = await app.locator(".invoices-recipient-toolbar fieldset").first().boundingBox();
  const schedule = await app.locator(".invoices-transaction-schedule").boundingBox();
  const delivery = await app.locator("[data-quote-delivery]").boundingBox();
  expect(schedule.x).toBeCloseTo(terms.x, 0);
  expect(schedule.y).toBeGreaterThan(delivery.y);
  if (width === 322) {
    expect(terms.x).toBeCloseTo(toolbar.x, 0);
    expect(delivery.x).toBeCloseTo(terms.x, 0);
    expect(delivery.y).toBeGreaterThan(terms.y);
  } else expect(delivery.y).toBeCloseTo(terms.y, 0);
  const { x, width: frameWidth } = await app.boundingBox();
  const clip = {
    x,
    y: terms.y - 12,
    width: frameWidth,
    height: toolbar.y + toolbar.height - terms.y + 24,
  };
  const path = info.outputPath(name + ".png");
  await app.page().screenshot({ path, clip });
  await info.attach(name, { path, contentType: "image/png" });
}

test("Terms switches drafts by keyboard and aligns with Send now and recipients", async ({
  world,
}, info) => {
  const { gm } = world;
  const { actorId } = await seedActor(gm);
  await seedServices(gm, actorId);
  await gm.evaluate(async () => {
    await game.modules.get("adventurers-ledger").api.openComposer();
  });
  const app = gm.locator('[data-manager-panel="compose"]');
  const terms = app.getByRole("group", { name: "Quote type", exact: true });
  const custom = terms.getByRole("radio", { name: "Custom quote" });
  const service = terms.getByRole("radio", { name: "Service quote" });
  await expect(custom).toBeChecked();
  await expect(app.getByRole("radio", { name: "Send now" })).toBeChecked();
  await setCustomDescription(app, "Road toll");
  await app.locator("[data-recipient-pair]").first().check();
  await layout(app, 820, info, "custom-820");
  await custom.press("ArrowRight");
  await expect(service).toBeChecked();
  await expect(service).toBeFocused();
  await expect(app.locator("[data-quote-field=serviceId]")).toBeVisible();
  await expect(app.locator("[data-recipient-total]")).toContainText("1 selected");
  await layout(app, 820, info, "service-820");
  await service.press("ArrowLeft");
  await expect(app.locator("[data-description-saved]")).toHaveText("Road toll");
  await layout(app, 322, info, "terms-322");
});
