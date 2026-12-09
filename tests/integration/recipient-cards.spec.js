import { checkSearchPlacement } from "./helpers/recipients.js";
import { sizeComposePane } from "./helpers/compose-pane.js";
import { expect, test } from "./helpers/world.js";
import { openOneOff } from "./helpers/invoice.js";
import { matchPaneWidth } from "./helpers/place-detail.js";

async function seedCards(gm, includeElin = true) {
  await gm.evaluate(async (extraPlayer) => {
    const players = [
      ["Alice", "#45ad91", ["Mira"]],
      ["Sam", "#a394e0", ["Yennefer of Vengerberg", "Anya"]],
      ["Elin", "#76b4ed", ["Tess"]],
      ["Rowan", "#dc9567", ["Fen", "Ash", "Wren", "Briar", "Reed", "Nia"]],
    ];
    const portraits = ["RangerBow", "FighterShield", "WizardTome", "PaladinHammer"];
    for (const [name, color, roster] of players) {
      if (name === "Elin" && !extraPlayer) continue;
      const user = await foundry.documents.User.create({
        name,
        color,
        role: CONST.USER_ROLES.PLAYER,
      });
      await foundry.documents.Actor.createDocuments(
        roster.map((actorName, index) => ({
          name: actorName,
          type: "character",
          ownership: { [user.id]: 3 },
          img:
            "systems/dnd5e/tokens/heroes/" +
            portraits[(name.length + index) % portraits.length] +
            ".webp",
        })),
      );
    }
  }, includeElin);
}

async function compareWidth(app, width, columns, info) {
  await sizeComposePane(app, width);
  const grid = app.locator(".invoices-recipient-grid");
  await expect
    .poll(() =>
      grid.evaluate((el) => {
        const cards = [...el.querySelectorAll("section:not([hidden])")];
        return cards.filter((card) => card.offsetTop === cards[0].offsetTop).length;
      }),
    )
    .toBe(columns);
  const block = app.locator("[data-recipient-picker]");
  expect(await block.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThan(2);
  const path = info.outputPath("recipient-cards-" + width + ".png");
  await block.screenshot({ path, animations: "disabled" });
  await info.attach("recipient-cards-" + width, { path, contentType: "image/png" });
}

test("recipient cards wrap by pane width and retain hidden roster selections", async ({
  world,
}, info) => {
  const { gm, open } = world;
  await gm.setViewportSize({ width: 1440, height: 1900 });
  await seedCards(gm);
  await open("Alice");
  await open("Rowan");
  await gm.evaluate(async () => {
    await game.modules.get("adventurers-ledger").api.openComposer();
  });
  const app = gm.locator('[data-manager-panel="compose"]');
  await sizeComposePane(app, 1164);
  for (const name of ["Mira", "Anya", "Ash", "Briar"])
    await app.getByRole("checkbox", { name: new RegExp(name) }).check();
  for (const [width, columns] of [
    [1164, 3],
    [594, 2],
    [322, 1],
  ])
    await compareWidth(app, width, columns, info);
  await checkRoster(app);
});

test("Left-aligned previews and full roster match the wide board", async ({ world }, info) => {
  const { gm, open } = world;
  await gm.setViewportSize({ width: 1800, height: 1000 });
  await seedCards(gm, false);
  await open("Alice");
  await open("Rowan");
  const host = await openOneOff(gm);
  await matchPaneWidth(host.locator("xpath=ancestor::*[@data-transaction][1]"), gm, 1440);
  for (const name of ["Mira", "Anya", "Ash", "Briar"])
    await host.getByRole("checkbox", { name: new RegExp(name) }).check();
  const grid = host.locator(".invoices-recipient-grid");
  const left = await grid.locator("section").first().boundingBox();
  const area = await grid.boundingBox();
  expect(left.x).toBeCloseTo(area.x, 0);
  await saveRosterView(host, info, "left-aligned-cards");
  const more = host.getByRole("button", { name: "Show 4 more actors" });
  await more.click();
  const dialog = host.getByRole("dialog", { name: "Rowan’s actors" });
  await expect(dialog).toContainText("Online · 2 of 6 selected");
  await saveRosterView(host, info, "open-roster");
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(more).toBeFocused();
});

async function saveRosterView(host, info, name) {
  const picker = host.locator("[data-recipient-picker]");
  const box = await picker.boundingBox();
  const clip = { x: box.x - 20, y: box.y - 24, width: box.width + 40, height: 360 };
  const path = info.outputPath(name + ".png");
  await host.page().screenshot({ clip, path });
  await info.attach(name, { path, contentType: "image/png" });
}

async function checkRoster(app) {
  await app.getByRole("searchbox").fill("Wren");
  const card = app.locator('[data-recipient-name="Rowan"]');
  const more = card.getByRole("button", { name: "Show 4 more actors" });
  const before = await card.boundingBox();
  await more.press("Enter");
  const roster = app.getByRole("dialog", { name: "Rowan’s actors" });
  await expect(roster.getByRole("checkbox")).toHaveCount(6);
  expect(await card.boundingBox()).toEqual(before);
  await roster.getByRole("checkbox", { name: /Wren/ }).press("Space");
  await expect(roster).toContainText("3 of 6 selected");
  await roster.getByRole("button", { name: "Close" }).press("Escape");
  await expect(more).toBeFocused();
  await expect(card.getByRole("checkbox")).toHaveCount(2);
  await expect(card.locator("[data-recipient-count]")).toHaveText("3 / 6");
  await expect(app.locator("[data-recipient-total]")).toHaveText("5 selected");
}

async function seedSearchOverflow(gm) {
  await gm.evaluate(async () => {
    const users = await foundry.documents.User.createDocuments(
      Array.from({ length: 10 }, (_, i) => ({
        name: "Guest " + (i + 1),
        role: CONST.USER_ROLES.PLAYER,
      })),
    );
    await foundry.documents.Actor.create({
      name: "Guild courier",
      type: "character",
      ownership: Object.fromEntries(users.map((u) => [u.id, 3])),
    });
  });
}

test("Recipients group searches users and actors at wide and narrow widths", async ({
  world,
}, info) => {
  const { gm } = world;
  await gm.setViewportSize({ width: 1660, height: 1500 });
  await seedCards(gm);
  await seedSearchOverflow(gm);
  const host = await openOneOff(gm);
  const search = host
    .locator("fieldset.invoices-form-group:has([data-recipient-total])")
    .getByRole("searchbox");
  await host.getByRole("radio", { name: "Recurring", exact: true }).check();
  for (const width of [1360, 326]) {
    await sizeComposePane(host, width);
    await expect(search).toBeVisible();
    await checkSearchPlacement(host, search, width);
    const settings = host.locator(".invoices-transaction__settings");
    const path = info.outputPath("recipient-search-" + width + ".png");
    const top = await host.locator(".invoices-transaction__heading").boundingBox();
    const end = await settings.boundingBox();
    await gm.screenshot({ path, clip: { ...top, height: end.y + end.height - top.y + 4 } });
    await info.attach("Recipient search at " + width + " px", { path, contentType: "image/png" });
    await search.fill("wReN");
    await expect(host.locator("[data-recipient-user]:visible")).toHaveCount(1);
    await expect(host.locator('[data-recipient-name="Rowan"]')).toBeVisible();
    await search.fill("ALic");
    await expect(host.locator('[data-recipient-name="Alice"]')).toBeVisible();
    await search.fill("");
  }
});

test("wide Ledger workspace fits two actors per row and keeps checkboxes square", async ({
  world,
}, info) => {
  const { gm } = world;
  await gm.setViewportSize({ width: 2560, height: 1400 });
  await seedCards(gm);
  const host = await openOneOff(gm);
  await matchPaneWidth(host.locator("xpath=ancestor::*[@data-transaction][1]"), gm, 1532);
  const card = host.locator('[data-recipient-name="Sam"]');
  const pair = card.getByRole("checkbox", { name: /Yennefer/ });
  await expect(card).toHaveCSS("width", "456px");
  await expect(host.locator('[data-recipient-name="Alice"]')).toHaveCSS("width", "266px");
  const choices = card.locator(".invoices-recipient-choice");
  const single = host.locator('[data-recipient-name="Alice"]');
  expect((await single.boundingBox()).y).toBe((await card.boundingBox()).y);
  expect((await choices.first().boundingBox()).y).toBe((await choices.last().boundingBox()).y);
  for (const checked of [false, true]) {
    await pair.setChecked(checked);
    expect(await pair.boundingBox()).toMatchObject({ width: 20, height: 20 });
  }
  await pair.press("Shift+Tab");
  await gm.keyboard.press("Tab");
  await expect(pair).toBeFocused();
  const block = host.locator("[data-recipient-picker]");
  const path = info.outputPath("roomy-workspace.png");
  await block.screenshot({ path });
  await info.attach("Roomy workspace", { path, contentType: "image/png" });
});
