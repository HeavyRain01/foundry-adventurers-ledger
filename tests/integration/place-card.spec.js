import { seedActor } from "./helpers/invoice.js";
import { openManager } from "./helpers/manager.js";
import { matchPaneWidth } from "./helpers/place-detail.js";
import { catalogRecord } from "./helpers/service-list.js";
import { expect, test } from "./helpers/world.js";

const courier = "Guild courier delivery";
const express = "Express delivery";
const image = "icons/environment/settlement/tavern.webp";

async function seedLinks(gm) {
  const service = (name) => catalogRecord(gm, { kind: "service", name, image, terms: {} });
  const serviceId = await service(courier);
  const variation = (name) => catalogRecord(gm, { kind: "variant", name, serviceId, terms: {} });
  const variantId = await variation(express);
  await variation("Overnight delivery");
  return [
    {
      attachment: { id: "courierPlaceLink1", name: courier, serviceId, terms: { rewards: [] } },
      overrides: [{ id: "expressOverride1", variantId, name: express, terms: { price: [] } }],
    },
    {
      attachment: {
        id: "ferryPlaceLink01",
        serviceId: await service("River ferry passage"),
        name: "River ferry passage",
        terms: {},
      },
      overrides: [],
    },
  ];
}

async function seedPlaces(gm) {
  await seedActor(gm);
  const journalId = await gm.evaluate(
    async () => (await game.journal.documentClass.create({ name: "Courier Guild Charter" })).id,
  );
  const base = {
    version: 4,
    kind: "place",
    name: "Courier Guild Hall",
    journalId,
    description: "The city guild handles sealed deliveries and urgent dispatches.",
  };
  const links = await seedLinks(gm);
  return {
    artwork: await catalogRecord(gm, { ...base, image, links }),
    fallback: await catalogRecord(gm, {
      ...base,
      links: links.map((link) => ({
        attachment: { ...link.attachment, id: link.attachment.id + "B" },
        overrides: link.overrides.map((override) => ({ ...override, id: override.id + "B" })),
      })),
    }),
    empty: await catalogRecord(gm, { ...base, links: [] }),
  };
}

async function capture(card, width, state, info) {
  const gm = card.page();
  await gm.setViewportSize({ width: width + 100, height: 1250 });
  await matchPaneWidth(card, gm, width);
  expect(await card.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  await card.screenshot({
    path: info.outputPath("place-" + state + "-" + width + ".png"),
    style: "#notifications { visibility: hidden }",
  });
}

async function checkDraft(ledger, group, variation) {
  await group
    .getByRole("button", { name: "Start transaction for " + (variation || courier) })
    .press("Enter");
  const choice = (field) => ledger.locator(`[data-quote-field="${field}"]:visible`);
  await expect(choice("serviceId")).toContainText(courier);
  await expect(choice("attachmentId")).toContainText("Courier Guild Hall");
  await expect(ledger.locator('select[name="attachmentId"]')).toHaveValue("courierPlaceLink1");
  await expect(choice("variantId")).toContainText(variation || /base service/i);
}

function placesDestination(ledger) {
  return ledger
    .getByRole("navigation", { name: "Pane 1 destination" })
    .getByRole("button", { name: "Places", exact: true });
}

async function checkDisclosure(card, group, info) {
  const toggle = group.getByRole("button", { name: courier, exact: true });
  const variation = group.getByRole("button", { name: express, exact: true });
  await expect(variation).toBeHidden();
  await expect(group.getByText("Overrides Rewards")).toBeVisible();
  for (const width of [1280, 412]) {
    await capture(card, width, "collapsed", info);
    await toggle.press("Space");
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(variation).toBeVisible();
    await expect(group.getByText("Overrides Price")).toBeVisible();
    await expect(group.getByText("Inherits all terms")).toBeVisible();
    await capture(card, width, "expanded", info);
    await toggle.press("Enter");
    await expect(variation).toBeHidden();
    await expect(toggle).toBeFocused();
  }
  await toggle.press("Enter");
}

test("Place groups wrap at board widths and start drafts with local selections", async ({
  world,
}, info) => {
  const { gm } = world;
  const places = await seedPlaces(gm);
  const ledger = await openManager(gm);
  const card = ledger.locator(".invoices-place-detail");
  const open = (placeId) =>
    ledger.locator(`[data-place-card] [data-catalog-detail="${placeId}"]`).press("Enter");
  const list = () => card.locator("[data-card-collection]").click();
  const placesTab = placesDestination(ledger);
  await placesTab.press("Enter");
  await open(places.empty);
  await expect(card.locator(".invoices-entity-start")).toBeDisabled();
  await capture(card, 960, "empty", info);
  await list();
  await open(places.fallback);
  await capture(card, 960, "fallback", info);
  await list();
  await open(places.artwork);
  const group = card.getByRole("region", { name: courier });
  await expect(group.locator(".invoices-linked-service")).toHaveCount(3);
  await checkDisclosure(card, group, info);
  await checkDraft(ledger, group, express);
  await placesTab.press("Enter");
  if (!(await card.isVisible())) await open(places.artwork);
  await checkDraft(ledger, group, "");
});
