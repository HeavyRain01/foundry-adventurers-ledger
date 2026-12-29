import { openComposePane, sizeComposePane } from "./helpers/compose-pane.js";
import { seedActor } from "./helpers/invoice.js";
import { openManager } from "./helpers/manager.js";
import { chooseRecipient } from "./helpers/recipients.js";
import { expect, test } from "./helpers/world.js";

async function saveList(app, name) {
  await app.locator("[data-list-new]").click();
  await app.getByLabel("List name").fill(name);
  await app.locator("[data-list-save]").click();
  await expect(app.locator("[data-saved-list] option:checked")).toHaveText(name);
}

async function reopen(gm, open = openComposePane) {
  await gm.reload();
  await gm.waitForFunction(
    () => game.ready && game.modules.get("adventurers-ledger")?.api && canvas.ready,
  );
  await open(gm);
}

// Keep the full form in one visible pane, including the bottom of the narrow layout.
async function openCapturePane(gm) {
  const viewport = { width: 1440, height: 2400 };

  await gm.setViewportSize(viewport);

  const ledger = await openManager(gm);
  const panel = ledger.locator('[data-manager-panel="compose"]:visible');

  await ledger.evaluate((node, height) => {
    foundry.applications.instances.get(node.id).setPosition({ top: 0, height });
  }, viewport.height);
  await expect(ledger.locator("[data-manager-panel]:visible")).toHaveCount(1);

  return panel;
}

async function capture(app, info, width) {
  const transaction = app.locator("[data-transaction]");

  await sizeComposePane(app, width + 2);
  await expect(transaction).toHaveCSS("width", width + "px");
  await expect(transaction).toBeInViewport({ ratio: 0.999 });

  const body = await transaction.screenshot({ animations: "disabled" });

  await info.attach("default-" + width, { body, contentType: "image/png" });
}

async function toggleDefault(app) {
  const control = app.getByLabel("My default list");
  await control.press("Space");
  await expect(control).not.toHaveAttribute("aria-busy", "true");
}

test("selected-only cards resize when only the third Actor remains", async ({ world }, info) => {
  const { gm } = world;
  await seedActor(gm);
  await seedActor(gm);
  await seedActor(gm);
  const app = await openCapturePane(gm);
  await sizeComposePane(app, 1362);
  const card = app.locator('[data-recipient-name="Payer"]');
  const pairs = card.locator("[data-recipient-pair]");
  const third = await pairs.nth(2).getAttribute("data-actor-id");
  await pairs.first().check();
  await chooseRecipient(app, third);
  const only = app.locator("[data-selected-only]");
  await only.check();
  await expect(card).toHaveCSS("width", "456px");
  await expect(pairs.nth(2)).toBeVisible();
  await pairs.first().uncheck();
  await expect(card.locator("[data-recipient-count]")).toHaveText("1 / 3");
  await expect(card).toHaveCSS("width", "266px");
  const roster = card.locator(".invoices-recipient-card__roster");
  await expect(roster).toHaveCSS("grid-template-columns", "240px");
  await capture(app, info, 1360);
  await capture(app, info, 326);
  await sizeComposePane(app, 1362);
  await only.uncheck();
  await expect(card).toHaveCSS("width", "456px");
  await expect(pairs.nth(2)).toBeChecked();
});

test("co-GMs share saved lists and choose independent defaults", async ({ world }) => {
  const { gm, open } = world;
  await seedActor(gm);
  await gm.evaluate(async () => {
    await foundry.documents.User.create({ name: "Relief GM", role: CONST.USER_ROLES.GAMEMASTER });
  });
  const first = await openComposePane(gm);
  await first.locator("[data-recipient-pair]").first().check();
  await saveList(first, "Morning");
  await toggleDefault(first);
  await first.locator("[data-selected-only]").check();
  await saveList(first, "Evening");
  const relief = await open("Relief GM");
  const second = await openComposePane(relief);
  await expect(second.locator("[data-saved-list]")).toHaveValue("");
  await second.locator("[data-saved-list]").selectOption({ label: "Evening" });
  await expect(second.locator("[data-selected-only]")).toBeChecked();
  await toggleDefault(second);
  await reopen(gm);
  await reopen(relief);
  await expect(first.locator("[data-saved-list] option:checked")).toHaveText("Morning");
  await expect(second.locator("[data-saved-list] option:checked")).toHaveText("Evening");
});

test("personal default restores selected-only recipients and recovers from empty", async ({
  world,
}, info) => {
  const { gm } = world;
  await seedActor(gm, { shared: true });
  const app = await openCapturePane(gm);
  const pairs = app.locator("[data-recipient-pair]");
  const only = app.getByLabel("Show only selected recipients");
  await pairs.first().check();
  await only.check();
  await expect(pairs.last()).toBeHidden();
  await saveList(app, "Friday party");
  await toggleDefault(app);
  await reopen(gm, openCapturePane);
  await expect(app.getByLabel("My default list")).toBeChecked();
  await expect(only).toBeChecked();
  await expect(pairs.first()).toBeChecked();
  await expect(pairs.last()).toBeHidden();
  await capture(app, info, 1360);
  await capture(app, info, 326);
  await pairs.first().press("Space");
  await expect(only).toBeFocused();
  await expect(app.getByText("No recipients selected.")).toBeVisible();
  await only.press("Space");
  await expect(pairs.last()).toBeVisible();
  await toggleDefault(app);
  await reopen(gm, openCapturePane);
  await expect(app.locator("[data-saved-list]")).toHaveValue("");
  await expect(pairs.first()).not.toBeChecked();
});

test("switching and deleting a default restores each list's view", async ({ world }) => {
  const { gm } = world;
  await seedActor(gm);
  const app = await openComposePane(gm);
  const only = app.locator("[data-selected-only]");
  await app.locator("[data-recipient-pair]").first().check();
  await saveList(app, "A");
  await toggleDefault(app);
  await only.check();
  await saveList(app, "B");
  await toggleDefault(app);
  await app.locator("[data-saved-list]").selectOption({ label: "A" });
  await expect(only).not.toBeChecked();
  await expect(app.locator("[data-list-default]")).not.toBeChecked();
  await reopen(gm);
  await expect(app.locator("[data-saved-list] option:checked")).toHaveText("B");
  await expect(only).toBeChecked();
  await app.locator("[data-list-delete]").click();
  await gm.getByRole("button", { name: "Delete list", exact: true }).click();
  await expect(app.locator("[data-saved-list]")).toHaveValue("");
  await reopen(gm);
  await expect(only).not.toBeChecked();
  await expect(app.locator("[data-recipient-pair]").first()).not.toBeChecked();
});
