import { paneBack } from "../helpers/pane-back.js";
import { seedActor } from "../helpers/invoice.js";
import { openManager } from "../helpers/manager.js";
import { matchPaneWidth } from "../helpers/place-detail.js";
import { catalogRecord } from "../helpers/service-list.js";
import { expect, test } from "../helpers/world.js";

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

async function checkLocalCards(ledger, card, group, info) {
  const link = group.getByRole("button", { name: courier, exact: true });
  await expect(group.locator("[data-place-disclosure]")).toHaveCount(0);
  await expect(group.getByText("1 variation with overrides")).toBeVisible();
  for (const width of [1280, 412]) await capture(card, width, "summary", info);
  await link.press("Space");
  const profile = ledger.locator(".invoices-service-card-profile");
  await expect(profile.getByText("Overrides Price")).toBeVisible();
  await expect(profile.getByText("Inherits all terms")).toBeVisible();
  await capture(profile, 412, "local-service", info);
  await profile.getByRole("button", { name: express, exact: true }).press("Enter");
  await expect(profile.locator("nav [aria-current=page]")).toHaveText(express);
  await capture(profile, 412, "local-variation", info);
  await profile.locator("[data-card-ancestor]").last().press("Enter");
  await profile.getByRole("button", { name: "Overnight delivery", exact: true }).press("Enter");
  await expect(profile.locator("nav button")).toHaveText(["Places", "Courier Guild Hall", courier]);
  await profile.locator("[data-card-ancestor]").last().press("Enter");
  await expect(
    profile.getByRole("button", { name: "Overnight delivery", exact: true }),
  ).toBeFocused();
  await checkDraft(ledger, profile, express);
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
  await expect(group.locator(".invoices-linked-service")).toHaveCount(1);
  await checkLocalCards(ledger, card, group, info);
  await placesTab.press("Enter");
  const parent = ledger.locator(".invoices-service-card-profile [data-card-ancestor]").first();
  if (await parent.isVisible()) await parent.press("Enter");
  if (!(await card.isVisible())) await open(places.artwork);
  await checkDraft(ledger, group, "");
});
test("Back keeps a local override in its Places pane after saving the parent", async ({
  world: { gm },
}) => {
  const places = await seedPlaces(gm);
  const ledger = await openManager(gm);
  await ledger.getByLabel("Layouts", { exact: true }).click();
  await ledger.getByRole("button", { name: "Two columns" }).click();
  await ledger.getByLabel("Pane 1 destination").locator('[value="places"]').click();
  const pane = ledger.locator("[data-manager-panel=places]:visible");
  const back = await paneBack(pane);
  await pane.locator('[data-place-card] [data-catalog-detail="' + places.artwork + '"]').click();
  await pane.getByRole("button", { name: courier, exact: true }).click();
  await pane.getByRole("button", { name: express, exact: true }).click();
  await pane.locator("[data-catalog-edit-inline]").click();
  await expect(pane.locator(".invoices-variation-editor")).toBeVisible();
  await back.press("Enter");
  await expect(pane.locator("[data-catalog-edit-inline]")).toBeFocused();
  await back.press("Enter");
  await expect(pane.getByRole("button", { name: express, exact: true })).toBeFocused();
  await back.press("Enter");
  await expect(pane.getByRole("button", { name: courier, exact: true })).toBeFocused();
  await pane.locator("[data-catalog-edit-inline]").click();
  await checkParentDraft(pane, back);
});

async function checkParentDraft(pane, back) {
  const name = pane.locator('[name="name"]');
  await name.fill("Renamed Place");
  await pane.getByRole("button", { name: courier, exact: true }).click();
  await pane.getByRole("button", { name: "Edit " + express }).click();
  await pane.page().getByRole("button", { name: "Save and continue" }).click();
  await expect(pane.locator(".invoices-variation-editor nav")).toContainText("Renamed Place");
  await back.press("Enter");
  await expect(name).toHaveValue("Renamed Place");
  await expect(pane.getByRole("button", { name: "Edit " + express })).toBeFocused();
}
