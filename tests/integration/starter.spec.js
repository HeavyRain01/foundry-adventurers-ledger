import { inventory, verifyFresh, captureNarrow } from "./helpers/starter.js";
import { openLedger, closeLedger } from "./helpers/manager.js";
import { catalogRecord } from "./helpers/service-list.js";
import { expect, test } from "./helpers/world.js";

test.use({ inspectStarter: true });

const modal = (gm) => gm.getByRole("dialog", { name: "Starter catalog", exact: true });
const button = (root, name) => root.getByRole("button", { name, exact: true });

async function launch(gm) {
  const root = await openLedger(gm);
  const dialog = modal(gm);

  await expect(button(dialog, "Import later")).toBeFocused();

  return { root, dialog };
}

async function manual(root) {
  await button(root, "Services").first().click();
  await button(root, "Starter catalog").click();
}

test("fresh import installs linked editable entries once", async ({ world }, info) => {
  const gm = world.gm;
  const { dialog, root } = await launch(gm);

  await dialog.screenshot({ path: info.outputPath("first.png") });
  await button(dialog, "Don’t ask again").hover();
  await dialog.screenshot({ path: info.outputPath("dismiss-hover.png") });
  await button(dialog, "Import now").click();
  await expect(dialog.getByText("6 new categories · General is default")).toBeVisible();
  await dialog.screenshot({ path: info.outputPath("review.png") });
  await button(dialog, "View contents").click();
  await expect(dialog.getByText(/Quick snack/)).toBeVisible();
  await button(dialog, "← Back to review").click();
  expect(await inventory(gm)).toHaveLength(0);
  await button(dialog, "Import catalog").click();
  await expect(dialog.getByText("31 entries added", { exact: true })).toBeVisible({
    timeout: 30000,
  });
  await button(dialog, "View services").click();
  await expect(root.getByText("Overnight stay", { exact: true }).first()).toBeVisible();
  await verifyFresh(gm);

  const removed = (await inventory(gm)).find((row) => row.kind === "place");

  await gm.evaluate(async (id) => {
    await game.journal.get(id).delete();
  }, removed.id);
  await button(root, "Starter catalog").click();
  await expect(dialog.getByText("No changes needed")).toBeVisible();
  expect(await inventory(gm)).toHaveLength(29);
});

test("existing world can dismiss, map categories and preserve names", async ({ world }, info) => {
  const gm = world.gm;
  const id = await catalogRecord(gm, { kind: "category", name: "Rooms and board" });

  await catalogRecord(gm, { kind: "service", name: "Overnight stay", terms: {} });

  const { root, dialog } = await launch(gm);

  await button(dialog, "Don’t ask again").click();
  await expect(dialog).toHaveCount(0);
  await manual(root);
  await button(dialog, "Review matches").click();
  await dialog.getByLabel("Lodging").selectOption(id);

  const field = dialog.getByLabel("New name");

  await expect(field).toHaveValue("Overnight stay (starter)");
  await field.fill("Overnight stay");
  await expect(button(dialog, "Import catalog")).toBeDisabled();
  await field.fill("New stay");
  await dialog.screenshot({ path: info.outputPath("matches.png") });
  await button(dialog, "Import catalog").click();
  await expect(dialog.getByText("30 entries added", { exact: true })).toBeVisible({
    timeout: 30000,
  });

  const rows = await inventory(gm);

  expect(rows.find((r) => r.name === "New stay").categoryId).toBe(id);
  expect(rows.filter((r) => r.name === "Overnight stay")).toHaveLength(1);
  expect(
    await gm.evaluate(() => game.settings.get("adventurers-ledger", "defaultCategoryId")),
  ).toBe(id);
});

test("later defers until reload and generic pricing uses selected currency", async ({ world }) => {
  const gm = world.gm;
  const { dialog } = await launch(gm);

  await button(dialog, "Import later").click();
  await closeLedger(gm);
  await openLedger(gm);
  await expect(dialog).toHaveCount(0);
  await gm.reload();
  await gm.waitForFunction(() => globalThis.game?.ready);
  await gm.waitForFunction(() => game.modules.get("adventurers-ledger")?.api && canvas.ready);

  const { root } = await launch(gm);

  await button(dialog, "Import later").click();
  await manual(root);
  await dialog.getByLabel("Catalog language").selectOption("uk");
  await dialog.getByLabel("Prices").selectOption("generic");
  await dialog.getByRole("combobox", { name: "Currency", exact: true }).selectOption({ index: 1 });

  const currency = await dialog
    .getByRole("combobox", { name: "Currency", exact: true })
    .inputValue();

  await button(dialog, "Import catalog").click();
  await expect(dialog.getByText("31 entries added", { exact: true })).toBeVisible({
    timeout: 30000,
  });

  const services = (await inventory(gm)).filter((r) => r.kind === "service");

  expect(services.some((r) => r.name === "Overnight stay")).toBe(false);
  expect(services.find((r) => r.terms.rewards)?.terms.rewards[0].tenderId).toBe(currency);
});

test("resume after an interrupted service write preserves edits and IDs", async ({ world }) => {
  const gm = world.gm;
  const { root, dialog } = await launch(gm);

  await button(dialog, "Import now").click();
  await gm.evaluate(() => {
    const hook = Hooks.on("preCreateJournalEntry", (doc) => {
      if (doc.getFlag("adventurers-ledger", "catalogEntry")?.name !== "Hot meal") return;
      Hooks.off("preCreateJournalEntry", hook);

      return false;
    });
  });
  await button(dialog, "Import catalog").click();
  await expect(button(dialog, "Resume import")).toBeVisible();
  await button(dialog, "Close").last().click();

  const bed = (await inventory(gm)).find((row) => row.name === "Overnight stay");

  await gm.evaluate(async (id) => {
    await game.journal
      .get(id)
      .update({ "flags.adventurers-ledger.catalogEntry.name": "Edited bed" });
  }, bed.id);
  await manual(root);
  await button(dialog, "Resume import").click();
  await expect(dialog.getByText("31 entries added", { exact: true })).toBeVisible();

  const rows = await inventory(gm);

  expect(rows).toHaveLength(30);
  expect(rows.find((row) => row.id === bed.id).name).toBe("Edited bed");
  expect(rows.find((row) => row.name === "Inn").links[0].attachment.serviceId).toBe(bed.id);
  expect(await gm.evaluate(() => game.tables.size)).toBe(1);
});

test("currency setup preserves language and the player has no importer", async ({
  world,
}, info) => {
  const { gm, open } = world;

  await gm.evaluate(() =>
    game.settings.set("adventurers-ledger", "paymentCurrencies", { definitions: [] }),
  );

  const { root, dialog } = await launch(gm);

  await button(dialog, "Import now").click();
  await dialog.getByLabel("Catalog language").selectOption("ru");
  await button(dialog, "Open currencies").click();
  await expect(root.locator('[data-manager-panel="currencies"]')).toBeVisible();
  await gm.evaluate(() =>
    game.settings.set("adventurers-ledger", "paymentCurrencies", {
      definitions: [{ kind: "actor", label: "Credits", path: "system.currency.gp" }],
    }),
  );
  await manual(root);
  await expect(dialog.getByLabel("Catalog language")).toHaveValue("ru");
  await captureNarrow(dialog, info);
  await expect(button(dialog, "Import catalog")).toBeVisible();
  await gm.keyboard.press("Escape");
  expect(await inventory(gm)).toHaveLength(0);

  const player = await open("Payer");
  const ledger = await openLedger(player);

  await expect(button(ledger, "Starter catalog")).toHaveCount(0);
  await expect(modal(player)).toHaveCount(0);
});

test("two GMs cannot install two copies", async ({ world }) => {
  const { gm, open } = world;
  const { dialog } = await launch(gm);

  await button(dialog, "Import now").click();
  await gm.evaluate(async () => {
    await foundry.documents.User.create({ name: "Relief GM", role: CONST.USER_ROLES.GAMEMASTER });
  });

  const relief = await open("Relief GM");
  const other = modal(relief);
  const root = await openLedger(relief);

  if (await relief.evaluate(() => game.user.id === game.users.activeGM.id))
    await button(other, "Import now").click();
  else await manual(root);
  await Promise.all([dialog, other].map((view) => button(view, "Import catalog").click()));
  await expect
    .poll(async () => [await dialog.innerText(), await other.innerText()].join(" "))
    .toMatch(/Another GM|already installed|Import interrupted/);
  await expect.poll(async () => (await inventory(gm)).length).toBe(30);
  await expect
    .poll(async () => [await dialog.innerText(), await other.innerText()].join(" "))
    .toContain("Your starter catalog is ready");
  expect(await gm.evaluate(() => game.tables.size)).toBe(1);
});

test("stale review returns to the choices without writing records", async ({ world }) => {
  const gm = world.gm;
  const { dialog } = await launch(gm);

  await button(dialog, "Import now").click();
  await catalogRecord(gm, { kind: "service", name: "Overnight stay", terms: {} });
  await button(dialog, "Import catalog").click();
  await expect(dialog.getByRole("alert")).toHaveText(
    "The world changed. Review your choices again.",
  );
  await expect(button(dialog, "Review matches")).toBeVisible();
  expect(await inventory(gm)).toHaveLength(1);
  expect(await gm.evaluate(() => game.tables.size)).toBe(0);
});
