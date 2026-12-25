import { test, expect } from "./helpers/world.js";
import { seedActor } from "./helpers/invoice.js";
import { guidedPane, capture } from "./helpers/guided.js";
import { sizeComposePane } from "./helpers/compose-pane.js";
import { catalogRecord } from "./helpers/service-list.js";
import { selectEntry } from "./helpers/catalog-choice.js";

async function party(gm) {
  await gm.evaluate(async () => {
    for (const [name, color, actor, portrait] of [
      ["Alice", "#45ad91", "Mira", "RangerBow"],
      ["Rowan", "#dc9567", "Wren", "WizardTome"],
      ["Sam", "#a394e0", "Aldren", "FighterShield"],
    ]) {
      const user = await foundry.documents.User.create({
        name,
        color,
        role: CONST.USER_ROLES.PLAYER,
      });
      await foundry.documents.Actor.create({
        name: actor,
        type: "character",
        ownership: { [user.id]: 3 },
        img: "systems/dnd5e/tokens/heroes/" + portrait + ".webp",
      });
    }
  });
}

async function seedCourier(gm) {
  await catalogRecord(gm, {
    kind: "service",
    name: "Guild courier",
    parameters: [{ name: "parcel", type: "number" }],
    terms: {
      source: { type: "text", text: "Deliver a sealed parcel." },
      price: [{ tender: '["actor","system.currency.gp",null,null]', amount: 5 }],
      rewards: [{ tenderId: '["actor","system.currency.sp",null,null]', parameter: "parcel" }],
    },
  });
}

async function checkGroups(host, width) {
  const bar = host.locator(".invoices-recipient-toolbar");
  const bounds = await bar.boundingBox();
  const [filters, lists] = await bar.locator("fieldset").all();
  const left = await filters.boundingBox();
  const right = await lists.boundingBox();
  expect(Math.abs(left.width - right.width)).toBeLessThan(1);
  expect(Math.abs(left.x - bounds.x)).toBeLessThan(1);
  expect(Math.abs(right.x + right.width - bounds.x - bounds.width)).toBeLessThan(1);
  expect(right.y > left.y + left.height).toBe(width === 356);
}

async function layout(host, width, count, label) {
  await host.page().mouse.move(0, 0);
  await sizeComposePane(host, width);
  const cards = host.locator("[data-recipient-user]:visible");
  await expect
    .poll(() =>
      cards.evaluateAll(
        (nodes) => nodes.filter((node) => node.offsetTop === nodes[0].offsetTop).length,
      ),
    )
    .toBe(count);
  const title = host.locator("[data-compose-prompt] h2");
  await checkGroups(host, width);
  const delivery = await host.locator("[data-quote-delivery]").boundingBox();
  const panel = await host.boundingBox();
  const heading = await title.boundingBox();
  expect(heading.height).toBeGreaterThan(25);
  expect(Math.abs(heading.x + heading.width / 2 - panel.x - panel.width / 2)).toBeLessThan(1);
  expect(Math.abs(delivery.x + delivery.width / 2 - panel.x - panel.width / 2)).toBeLessThan(1);
  expect(delivery.width).toBeGreaterThanOrEqual(Math.min(width - 36, 1632));
  expect(delivery.height).toBeGreaterThanOrEqual(58);
  const first = cards.first();
  expect((await first.boundingBox()).width).toBeGreaterThanOrEqual(width === 2128 ? 526 : 300);
  expect((await first.locator("img").first().boundingBox()).width).toBeGreaterThanOrEqual(
    width === 2128 ? 74 : 58,
  );
  expect((await first.locator("input").first().boundingBox()).width).toBeGreaterThanOrEqual(26);
  await capture(host, label + "-" + width);
}

async function saveParty(host) {
  await host.locator("[data-list-new]").click();
  await host.locator("[data-list-name]").fill("Friday party");
  await host.locator("[data-list-save]").click();
  await expect(host.locator("[data-saved-list] option:checked")).toHaveText("Friday party");
  await host.locator("[data-list-default]").check();
  await expect(host.locator("[data-list-default]")).not.toHaveAttribute("aria-busy", "true");
  for (const action of ["edit", "delete", "new"]) {
    const box = await host.locator("[data-list-" + action + "]").boundingBox();
    expect([box.width, box.height]).toEqual([44, 44]);
  }
}

async function checkActorLink(host) {
  const link = host.locator('[data-recipient-name="Alice"] [data-recipient-sheet]');
  const id = await link.getAttribute("data-recipient-sheet");
  await link.press("Enter");
  await expect
    .poll(() => host.page().evaluate((id) => game.actors.get(id).sheet.rendered, id))
    .toBe(true);
  await host.page().evaluate(async (id) => {
    await game.actors.get(id).sheet.close();
  }, id);
  await expect(link).toBeFocused();
  await expect(host.locator("[data-recipient-pair]:checked")).toHaveCount(1);
}

async function shared(host) {
  const next = host.locator("[data-guide-next]");
  await expect(next).toBeDisabled();
  await host.locator('[data-recipient-name="Alice"] img').click();
  await checkActorLink(host);
  await expect(next).toBeEnabled();
  await host.locator("[data-delivery=shared]").click();
  await expect(next).toBeDisabled();
  await expect(host.locator("[data-compose-prompt] h2")).toHaveText("Who will share this quote?");
  await host.locator('[data-recipient-name="Sam"] input').press("Space");
  await expect(next).toBeEnabled();
  await expect(host.locator("[data-recipient-total]")).toContainText("2 selected");
  await saveParty(host);
}

async function openParty({ gm, open }) {
  await party(gm);
  await seedCourier(gm);
  await open("Alice");
  await open("Rowan");
  const host = await guidedPane(gm, 2128);
  await host.getByRole("radio", { name: "Service quote" }).check();
  await selectEntry(host, "Service", "Guild courier");
  await host.locator("[data-guide-next]").click();
  await expect(host).toHaveAttribute("data-guided-step", "recipients");
  return host;
}

test("Guided Recipients centers the party and keeps shared selections when resizing", async ({
  world,
}) => {
  const host = await openParty(world);
  await layout(host, 2128, 3, "separate");
  await shared(host);
  await layout(host, 2128, 3, "shared");
  await layout(host, 1320, 3, "shared");
  await layout(host, 1440, 3, "shared");
  await host.locator("[data-selected-only]").check();
  await layout(host, 740, 2, "shared");
  await layout(host, 356, 1, "shared");
  await host.locator("[data-selected-only]").uncheck();
  await host.locator("[data-recipient-search]").fill("aldren");
  await expect(host.locator("[data-recipient-user]:visible")).toHaveCount(1);
  await capture(host, "search");
  await host.locator("[data-recipient-search]").fill("");
  await host.locator("[data-compose-view=full]").check();
  await expect(host.locator("[data-recipient-pair]:checked")).toHaveCount(2);
  await host.locator("[data-compose-view=guided]").check();
  await expect(host.locator("[data-delivery=shared]")).toHaveAttribute("aria-pressed", "true");
  await host.locator("[data-guide-next]").click();
  await expect(host).toHaveAttribute("data-guided-step", "inputs");
});

test("Guided filters center a single player and keep roster choices", async ({ world: { gm } }) => {
  for (let i = 0; i < 3; i++) await seedActor(gm);
  const host = await guidedPane(gm, 740);
  await host.locator("[name=title]").fill("Dinner at the Kingfisher");
  await host.locator("[data-guide-next]").click();
  const card = host.locator("[data-recipient-user]");
  await card.locator("[data-recipient-more]").click();
  const dialog = host.locator("[data-roster-dialog]");
  await dialog.locator("input").last().check();
  await dialog.locator("[data-roster-close]").press("Escape");
  await expect(card.locator("[data-recipient-more]")).toBeFocused();
  await card.locator("img").first().click();
  await host.locator("[data-selected-only]").check();
  await expect(card.locator("[data-recipient-pair]:visible:checked")).toHaveCount(2);
  await layout(host, 740, 1, "multiple");
  expect((await card.boundingBox()).width).toBeGreaterThan(700);
  await host.locator("[data-recipient-status=online]").click();
  await expect(host.locator("[data-no-pairs]")).toBeVisible();
  await host.locator("[data-recipient-status=offline]").click();
  await expect(card).toBeVisible();
  await card.locator("img:visible").first().click();
  await expect(card.locator("[data-recipient-pair]:visible")).toHaveCount(1);
  const rect = await card.boundingBox(),
    bounds = await host.boundingBox();
  expect(Math.abs(rect.x + rect.width / 2 - bounds.x - bounds.width / 2)).toBeLessThan(1);
  await capture(host, "selected-only");
});
