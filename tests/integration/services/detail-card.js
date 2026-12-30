import { matchPaneWidth } from "../helpers/place-detail.js";
import { expect } from "../helpers/world.js";

export async function checkDetailCard(pane, info, width, kind) {
  const card = pane.locator(".invoices-service-card-profile");
  const gm = pane.page();
  await gm.setViewportSize({ width: width + 100, height: 2000 });
  await matchPaneWidth(card, gm, width);
  await gm
    .locator("#notifications .notification")
    .filter({ hasText: /resolution/i })
    .evaluateAll((notes) => notes.forEach((note) => note.click()));
  if (width === 2440) await checkInputTable(card, gm);
  const toggle = card.locator("[data-description-toggle]");
  if (kind === "service") await checkVariationButtons(card);
  else
    await expect(card.locator(".invoices-term-source")).toHaveText([
      "Description · Inherited from service",
      "Overridden",
      "Inherited",
    ]);
  await expectCorner(card.locator(".invoices-card-actions"), 0);
  for (const state of ["collapsed", "expanded"]) {
    await expect(toggle).toHaveAttribute("aria-expanded", String(state === "expanded"));
    if (kind === "service") await checkBottomSection(card);
    expect(await card.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
    const path = info.outputPath(kind + "-" + width + "-" + state + ".png");
    await card.screenshot({ path, style: "#notifications { visibility: hidden }" });
    await info.attach(kind + " " + width + " " + state, { path, contentType: "image/png" });
    await toggle.press("Enter");
    await expect(toggle).toBeFocused();
  }
}

async function checkBottomSection(card) {
  const section = await card.locator(".invoices-attached-variations").boundingBox();
  const overview = await card.locator(".invoices-service-card-profile__overview").boundingBox();
  const details = await card.locator(".invoices-service-card-profile__details").boundingBox();
  const artwork = await card.locator(".invoices-catalog-detail-profile__artwork").boundingBox();
  for (const block of [artwork, overview, details]) {
    expect(section.y).toBeGreaterThanOrEqual(block.y + block.height);
  }
  expect(Math.abs(section.x - artwork.x)).toBeLessThan(1);
}

async function checkVariationButtons(card) {
  const start = card.locator(".invoices-variation-transaction .invoices-entity-start");
  await expect(start).toHaveCount(3);
  await expect(start.first()).toHaveText("");
  await expect(start.first()).toHaveAttribute("data-tooltip", "INVOICES.StartTransaction");
  await expect(start.first()).toHaveCSS("width", "44px");
  await expect(start.first()).toHaveCSS("height", "44px");
  await expectCorner(start.first(), 8);
}

async function expectCorner(control, inset) {
  const box = await control.boundingBox();
  const parent = await control.locator("..").boundingBox();
  expect(Math.abs(parent.x + parent.width - box.x - box.width - inset)).toBeLessThan(1);
  expect(Math.abs(box.y - parent.y - inset)).toBeLessThan(1);
}

async function checkInputTable(card, gm) {
  const inputs = card.locator(".invoices-catalog-inputs__entry");
  await expect(inputs).toHaveCount(4);
  await expect(inputs.locator(".invoices-catalog-inputs__type")).toHaveText([
    "Number",
    "Text",
    "Choice",
    "RollTable",
  ]);
  await expect(inputs.locator(".invoices-catalog-inputs__value")).toHaveText([
    "@parcels",
    "City, Rural",
    "Courier delivery notes",
  ]);
  for (const input of await inputs.all()) await expect(input).toHaveCSS("border-top-width", "1px");
  const link = card.getByRole("link", { name: "Courier delivery notes" });
  await link.press("Enter");
  const sheet = gm
    .locator(".application.sheet")
    .filter({ has: gm.getByRole("heading", { name: /Courier delivery notes/ }) });
  await expect(sheet).toBeVisible();
  await sheet.getByRole("button", { name: "Close Window" }).click();
  await expect(link).toBeFocused();
}
