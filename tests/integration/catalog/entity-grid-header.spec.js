import { verifyCategoryBadge, verifyDefault } from "../helpers/category-grid.js";
import { openManager } from "../helpers/manager.js";
import { catalogRecord, seedVariations } from "../helpers/service-list.js";
import { expect, test } from "../helpers/world.js";

const examples = [
  [
    "service",
    "Services",
    "Guild courier delivery",
    "Send sealed parcels across the city through the courier guild.",
  ],
  [
    "place",
    "Places",
    "Courier Guild Hall",
    "The city guild handles sealed deliveries and urgent dispatches.",
  ],
  ["category", "Categories", "Transport", "Travel and delivery across the city."],
];

async function setPaneWidth(pane, width) {
  await pane.evaluate((element, pixels) => {
    element.style.inlineSize = `${pixels}px`;
    element.style.maxInlineSize = "none";
    element.style.boxSizing = "border-box";
  }, width);
  await expect(pane).toHaveCSS("width", `${width}px`);
}

async function verifyGrid(pane, card, kind, info) {
  const grid = pane.locator(".invoices-record-grid");
  for (const [width, columns] of [
    [2304, 6],
    [828, 2],
    [412, 1],
  ]) {
    await setPaneWidth(pane, width);
    const tracks = await grid.evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(" "));
    expect(tracks).toHaveLength(columns);
    expect((await card.boundingBox()).width).toBeCloseTo(parseFloat(tracks[0]), 0);
    if (width === 828) await grid.screenshot({ path: info.outputPath(kind + "-grid-828.png") });
  }
}

async function comparePane(manager, kind, id, info) {
  const card = manager.locator(`[data-${kind}-card="${id}"]`);
  const destination = { service: "catalog", place: "places", category: "categories" }[kind];
  const pane = manager.locator(`[data-manager-panel="${destination}"]`);
  await verifyGrid(pane, card, kind, info);
  if (kind === "service") {
    const badge = card.locator(".invoices-category-label");
    await verifyCategoryBadge(card);
    await expect(badge.getByRole("button", { name: "Transport" })).toBeVisible();
  }
  const width = kind === "category" ? 564 : 452;
  await setPaneWidth(pane, width);
  if (kind === "category") await verifyDefault(card, pane);
  const header = card.locator(".invoices-entity-grid-header");
  await expect(header).toBeVisible();
  await expect(header.locator("h3 button")).toHaveCSS("font-size", "22px");
  const actions = card.locator("footer .invoices-card-actions button");
  await expect(actions.nth(0)).toHaveAttribute(`data-${kind}-edit`, id);
  await expect(actions.nth(1)).toHaveAttribute(`data-${kind}-delete`, id);
  expect(await header.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  await info.attach(`${kind}-pane-${width}`, {
    body: await pane.screenshot(),
    contentType: "image/png",
  });
  await header.locator("[data-catalog-detail]").click();
  await expect(pane.locator("[data-card-collection]")).toBeVisible();
}

async function seedCategories(gm) {
  const general = await catalogRecord(gm, { kind: "category", name: "General" });
  await gm.evaluate(
    (id) => game.settings.set("adventurers-ledger", "defaultCategoryId", id),
    general,
  );
  return catalogRecord(gm, { kind: "category", name: "Transport", description: examples[2][3] });
}

async function seedExamples(gm) {
  const journalId = await gm.evaluate(
    async () => (await foundry.documents.JournalEntry.create({ name: "Courier Guild Charter" })).id,
  );
  const transport = await seedCategories(gm);
  const rows = [];
  for (const [kind, destination, name, description] of examples) {
    const id =
      kind === "category"
        ? transport
        : await catalogRecord(gm, {
            kind,
            name,
            description,
            image: "icons/svg/castle.svg",
            journalId,
            categoryId: kind === "service" ? transport : undefined,
            terms: { source: { type: "text", text: description } },
          });
    rows.push({ kind, destination, id });
  }
  const [service, place] = rows;
  await catalogRecord(gm, {
    kind: "attachment",
    name: "Guild courier delivery",
    serviceId: service.id,
    placeId: place.id,
  });
  return rows;
}

async function verifyHeader(card) {
  const bounds = (selector) => card.locator(selector).boundingBox();
  const [header, grip, art, title, actions, footer] = await Promise.all([
    bounds("header"),
    bounds("[data-catalog-drag]"),
    bounds(".invoices-entity-grid-header__art"),
    bounds("h3"),
    bounds(".invoices-card-actions"),
    bounds("footer"),
  ]);
  expect(grip.y).toBeCloseTo(art.y, 0);
  expect(grip.height).toBeCloseTo(art.height, 0);
  expect(title.y).toBeCloseTo(art.y, 0);
  expect(actions.y).toBeGreaterThanOrEqual(header.y + header.height);
  expect(actions.x + actions.width).toBeCloseTo(footer.x + footer.width, 0);
}

async function seedNarrowExamples(gm) {
  const journalId = await gm.evaluate(
    async () => (await foundry.documents.JournalEntry.create({ name: "Пу-пу-пу" })).id,
  );
  for (const [name, text, journal] of [
    ["Rundku", "Tralalero {{Tralalaero}}", journalId],
    ["Romb", "OLALAL", null],
  ]) {
    const serviceId = await catalogRecord(gm, {
      kind: "service",
      name,
      image: name === "Rundku" ? "icons/svg/castle.svg" : "",
      journalId: journal,
      terms: { source: { type: "text", text } },
    });
    if (name === "Rundku") await seedVariations(gm, serviceId);
  }
}

async function verifyAlignedFooters(manager) {
  await setPaneWidth(manager.locator("[data-manager-panel=catalog]"), 828);
  const footers = manager.locator("[data-service-card] footer");
  await expect(footers.locator("small")).toHaveText([/^[04] variations$/, /^[04] variations$/]);
  await expect(footers.getByText("4 variations", { exact: true })).toHaveCount(1);
  await expect(footers.getByText("0 variations", { exact: true })).toHaveCount(1);
  expect((await footers.first().boundingBox()).y).toBeCloseTo(
    (await footers.last().boundingBox()).y,
    0,
  );
}

test("wide and narrow Service cards align the minimal header with the artwork", async ({
  world,
}, info) => {
  const { gm } = world;
  await seedNarrowExamples(gm);
  const manager = await openManager(gm);
  await manager.getByRole("button", { name: "Services", exact: true }).first().click();
  await verifyAlignedFooters(manager);
  for (const name of ["Rundku", "Romb"]) {
    const card = manager.locator("[data-service-card]").filter({ hasText: name });
    await expect(card).toBeVisible();
    for (const width of [536, 422]) {
      await card.evaluate((element, pixels) => {
        element.style.width = `${pixels}px`;
        element.style.boxSizing = "border-box";
      }, width);
      await verifyHeader(card);
      await info.attach(`${name}-${width}`, {
        body: await card.screenshot(),
        contentType: "image/png",
      });
    }
  }
});

test("catalog header examples open details with the linked Journal at the design pane widths", async ({
  world,
}, info) => {
  const { gm } = world;
  const rows = await seedExamples(gm);
  const manager = await openManager(gm);
  for (const { kind, destination, id } of rows) {
    await manager.getByRole("button", { name: destination, exact: true }).first().click();
    const card = manager.locator(`[data-${kind}-card="${id}"]`);
    await expect(card.locator("[data-catalog-journal]")).toHaveCount(0);
    await comparePane(manager, kind, id, info);
    const journal = manager.locator("[data-catalog-journal]:visible");
    await expect(journal).toHaveCount(kind === "category" ? 0 : 1);
    if (kind !== "category") {
      await journal.click();
      const sheet = gm.locator(".application").filter({
        has: gm.getByRole("heading", { name: "Courier Guild Charter", exact: true }),
      });
      await expect(sheet).toBeVisible();
      await sheet.getByRole("button", { name: "Close Window" }).click();
      await expect(sheet).toHaveCount(0);
    }
  }
});
