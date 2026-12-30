import { sizeComposePane } from "../helpers/compose-pane.js";
import { captureUI } from "../helpers/evidence.js";
import { openOneOff, seedActor } from "../helpers/invoice.js";
import { closeLedger } from "../helpers/manager.js";
import { chooseRecipient, expectComposerToFillPane } from "../helpers/recipients.js";
import { expect, test } from "../helpers/world.js";

async function addUsers(gm, count) {
  await gm.evaluate(async (total) => {
    const users = await foundry.documents.User.createDocuments(
      Array.from({ length: total }, (_, index) => ({
        name: `Courier ${game.users.size + index}`,
        role: CONST.USER_ROLES.PLAYER,
      })),
    );
    await foundry.documents.Actor.create({
      name: "Elin",
      type: "character",
      ownership: Object.fromEntries(
        users.map(({ id }) => [id, CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER]),
      ),
    });
  }, count);
}

async function capturePicker(composer, info, name) {
  const path = info.outputPath(name + ".png");
  await composer.locator("[data-recipient-picker]").screenshot({ path });
  await info.attach(name, { path, contentType: "image/png" });
}

async function checkExactFit(gm, info) {
  const retired = await gm.evaluate(() =>
    ["recipientDisplay", "recipientSearchThreshold"].filter((key) =>
      game.settings.settings.has("adventurers-ledger." + key),
    ),
  );
  expect(retired).toEqual([]);
  await addUsers(gm, 2);
  const composer = await openOneOff(gm);
  await sizeComposePane(composer, 322);
  await expect(composer.locator("[data-recipient-user]:visible")).toHaveCount(2);
  await expect(composer.getByRole("searchbox")).toHaveCount(0);
  await capturePicker(composer, info, "exact-fit");
  await closeLedger(gm);
}

test("TX-U01 two-row preview follows pane width and searches every eligible card", async ({
  world,
}, info) => {
  const { gm } = world;
  await checkExactFit(gm, info);
  await addUsers(gm, 1);
  const composer = await openOneOff(gm);
  await sizeComposePane(composer, 322);
  const cards = composer.locator("[data-recipient-user]:visible");
  const search = composer.getByRole("searchbox", { name: "Search players or characters" });
  await expect(cards).toHaveCount(2);
  await capturePicker(composer, info, "overflow");
  await search.fill("CoURiEr");
  await expect(cards).toHaveCount(3);
  await capturePicker(composer, info, "all-matches");
  await search.fill("eLi");
  await expect(cards).toHaveCount(3);
  await search.fill("absent");
  await expect(composer.locator("[data-no-pairs]")).toBeVisible();
  await search.clear();
  await expect(cards).toHaveCount(2);
  await sizeComposePane(composer, 1100);
  await expect(cards).toHaveCount(3);
  await expect(search).toBeHidden();
  await expectComposerToFillPane(composer);
});

async function openActorFromPicker(gm, payer, actorId) {
  const pages = gm.context().pages();
  await payer.locator(`[data-recipient-sheet="${actorId}"]`).click();
  await expect
    .poll(() => gm.evaluate((id) => game.actors.get(id).sheet.rendered, actorId))
    .toBe(true);
  expect(gm.context().pages()).toEqual(pages);
}

async function filterRecipients(composer, payer, open) {
  const status = composer.getByRole("group", { name: "Connection status" });
  const bystander = composer.locator('[data-recipient-name="Bystander"]');
  await composer.getByRole("searchbox").clear();
  await status.getByRole("button", { name: "Offline" }).click();
  await expect(payer).toBeHidden();
  await expect(bystander.getByText("Offline", { exact: true })).toBeVisible();
  await open("Bystander");
  await expect(bystander).toBeHidden();
  await status.getByRole("button", { name: "All", exact: true }).click();
  await expect(bystander.getByText("Online", { exact: true })).toBeVisible();
  await composer.getByRole("searchbox").fill("bystander");
  await expect(payer).toBeHidden();
  await composer.getByRole("searchbox").clear();
}

async function seedPlayerRoster(gm) {
  const player = await seedActor(gm, { shared: true });
  await seedActor(gm);
  const extra = await seedActor(gm);
  await gm.evaluate(
    (id) =>
      game.actors
        .get(id)
        .update({ name: "Zircon" })
        .then(() => true),
    extra.actorId,
  );
  await addUsers(gm, 3);
  return player;
}

test("TX-U02 recipient filters and native actor links preserve the selected pair", async ({
  world,
}, info) => {
  const { gm, open } = world;
  await open("Payer");
  const { actorId, payerId } = await seedPlayerRoster(gm);
  const composer = await openOneOff(gm);
  await sizeComposePane(composer, 322);
  const search = composer.getByRole("searchbox");
  await search.fill("zirC");
  const payer = composer.locator(`[data-recipient-user="${payerId}"]`);
  const choice = payer.locator(`[data-actor-id="${actorId}"]`);
  await chooseRecipient(composer, actorId, payerId);
  await expect(payer.locator("[data-recipient-count]")).toHaveText("1 / 3");
  await expect(payer.getByText("Online", { exact: true }).first()).toBeVisible();
  await expect(choice).toBeVisible();
  await filterRecipients(composer, payer, open);
  await expect(choice).toBeChecked();
  await search.fill("payer");
  await openActorFromPicker(gm, payer, actorId);
  await expect(choice).toBeChecked();
  await gm.evaluate((id) => game.actors.get(id).sheet.close(), actorId);
  await captureUI(gm, info, "recipients-selection-preserved");
});
