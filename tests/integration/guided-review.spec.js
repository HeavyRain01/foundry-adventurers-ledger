import { test, expect } from "./helpers/world.js";
import { seedActor } from "./helpers/invoice.js";
import { chooseRecipient } from "./helpers/recipients.js";
import { guidedPane, capture } from "./helpers/guided.js";
import { catalogRecord } from "./helpers/service-list.js";
import { selectEntry } from "./helpers/catalog-choice.js";
import { sizeComposePane } from "./helpers/compose-pane.js";

async function recipients(gm) {
  const actors = [await seedActor(gm), await seedActor(gm), await seedActor(gm)];
  for (const [index, name] of ["Mira", "Aldren", "Triss Merigold"].entries()) {
    await gm.evaluate(
      ({ id, name }) =>
        game.actors
          .get(id)
          .update({ name })
          .then(() => true),
      { id: actors[index].actorId, name },
    );
  }
  return actors;
}

async function start(gm) {
  const actors = await recipients(gm);
  const keys = ["gp", "sp", "cp"].map((key) =>
    JSON.stringify(["actor", "system.currency." + key, null, null]),
  );
  await catalogRecord(gm, {
    kind: "service",
    name: "Guild courier",
    image: "icons/environment/settlement/tavern.webp",
    parameters: [{ name: "parcels", type: "number" }],
    terms: {
      source: { type: "text", text: "Deliver {{parcels}} parcels to Market Gate." },
      price: keys.map((tender) => ({ tender, parameter: "parcels" })),
      rewards: keys.map((tenderId, index) => ({ tenderId, amount: index + 1 })),
    },
  });
  const host = await guidedPane(gm, 2128);
  await host.getByRole("radio", { name: "Service quote" }).check();
  await selectEntry(host, "Service", "Guild courier");
  await host.locator("[data-guide-next]").click();
  for (const { actorId, payerId } of actors) await chooseRecipient(host, actorId, payerId);
  await host.locator("[data-guide-next]").click();
  await host.getByLabel("parcels", { exact: true }).fill("7");
  return host;
}

const center = (box) => box.x + box.width / 2;

async function checkInputs(host) {
  const terms = host.locator("[data-adjustment-summary] section:visible");
  await expect(terms).toHaveCount(2);
  const description = await host.locator("[data-quote-description]:visible").boundingBox();
  for (const section of await terms.all()) {
    const box = await section.boundingBox();
    expect(Math.abs(box.width - description.width)).toBeLessThan(2);
    const images = section.locator("img");
    await expect(images).toHaveCount(3);
    const first = await images.first().boundingBox();
    expect((await images.last().boundingBox()).y).toBeCloseTo(first.y, 0);
  }
  await capture(host, "results-2128");
}

async function checkRecipients(host, width) {
  await sizeComposePane(host, width);
  const group = host.locator(".invoices-draft-summary__recipients");
  await expect(group.locator("button")).toHaveCount(3);
  await capture(host, "recipients-" + width);
  const rows = await group.evaluate((section) => {
    const { left, width } = section.getBoundingClientRect();
    const lines = new Map();
    for (const button of section.querySelectorAll("button")) {
      const box = button.getBoundingClientRect();
      const row = lines.get(box.top) ?? { left: box.left, right: null, gap: Infinity };
      if (row.right !== null) row.gap = Math.min(row.gap, box.left - row.right);
      row.right = box.right;
      lines.set(box.top, row);
    }
    return [...lines.values()].map((row) => ({
      gap: row.gap,
      offset: Math.abs((row.left + row.right - width) / 2 - left),
    }));
  });
  for (const row of rows) {
    expect(row.gap).toBeGreaterThanOrEqual(15);
    expect(row.offset).toBeLessThan(2);
  }
}

async function checkReview(host, width) {
  await sizeComposePane(host, width);
  const page = host.locator(".invoices-review-page");
  await capture(host, "review-" + width);
  const box = await page.boundingBox();
  const back = await page.locator("[data-draft-back]").boundingBox();
  const send = await page.locator("[data-action=issue]").boundingBox();
  await expect(page.locator("[data-player-alert]")).toHaveCount(0);
  const artwork = page.locator(".invoices-invoice-header button");
  await expect(artwork).toHaveCSS("width", "68px");
  await expect(artwork).toHaveCSS("height", "68px");
  const choice = await page.locator(".invoices-preview-recipient__actor").first().boundingBox();
  const picker = await page.locator(".invoices-preview-recipient").boundingBox();
  const description = await page.locator(".invoices-invoice-pane__description").boundingBox();
  expect(Math.abs(center(picker) - center(box))).toBeLessThan(2);
  expect(Math.abs(center(description) - center(box))).toBeLessThan(2);
  expect(description.y).toBeGreaterThan(picker.y + picker.height);
  expect(choice.height).toBeGreaterThanOrEqual(70);
  expect(back.y).toBeGreaterThan(choice.y + choice.height);
  expect(back.width).toBeCloseTo(send.width, 0);
  expect(back.height).toBeGreaterThanOrEqual(width === 2128 ? 70 : 52);
  expect(Math.abs((center(back) + center(send)) / 2 - center(box))).toBeLessThan(2);
  if (width === 356) expect(send.y).toBeGreaterThan(back.y + back.height);
  else expect(send.y).toBeCloseTo(back.y, 0);
}

test("Guided gives all three results equal room and centers Review actions after the invoice", async ({
  world: { gm },
}) => {
  const host = await start(gm);
  await checkInputs(host);
  for (const width of [2128, 740, 356]) await checkRecipients(host, width);
  await host.locator("[data-guide-review]").press("Enter");
  const page = host.locator(".invoices-review-page");
  await expect(page.locator(".invoices-invoice-details")).toBeVisible();
  for (const width of [2128, 740, 356]) await checkReview(host, width);
  const choices = page.locator(".invoices-preview-recipient input");
  await choices.first().press("ArrowRight");
  await expect(choices.nth(1)).toBeChecked();
  await expect(page.locator("[data-player-alert]")).toHaveCount(0);
  await page.locator("[data-draft-back]").press("Enter");
  await expect(host.locator("[data-guide-review]")).toBeFocused();
  await expect(host.locator("[data-player-alert] [value=notify]")).toBeChecked();
});
