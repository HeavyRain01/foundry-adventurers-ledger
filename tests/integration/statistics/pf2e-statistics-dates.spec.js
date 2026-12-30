import { expect, test } from "../helpers/world.js";
import { openManager } from "../helpers/manager.js";

test("PF2e endpoints accept localized suggestions, Today and keyboard cancellation", async ({
  world,
}, info) => {
  const gm = world.gm;
  await setupClock(gm);
  const clock = await gm.evaluate(() => game.time.worldTime);
  const ledger = await openManager(gm);
  await ledger.getByRole("button", { name: "Statistics", exact: true }).click();
  await ledger.getByLabel("Date range").selectOption("custom");
  const editor = ledger.getByRole("dialog", { name: "Custom date range" });
  const from = editor.getByLabel("From", { exact: true });
  await from.fill("15 pha");
  await expect(editor.getByRole("option", { name: /15 Pharast/ })).toBeVisible();
  await editor.screenshot({ path: info.outputPath("pf2e-suggestions.png") });
  await from.press("Escape");
  await expect(from).toHaveValue("15 pha");
  await from.press("ArrowDown");
  await from.press("Enter");
  await expect(from).toHaveValue(/^15 Pharast \d+$/);
  await pickCalistril(editor, from);
  const through = editor.getByLabel("Through", { exact: true });
  await through.fill("Today");
  await editor.getByRole("option", { name: /Today ·/ }).click();
  await editor.getByRole("button", { name: "Apply" }).click();
  await expect(ledger.getByLabel("Date range")).toHaveValue("custom-active");
  expect(await gm.evaluate(() => game.time.worldTime)).toBe(clock);
});

function setupClock(gm) {
  return gm.evaluate(() =>
    game.settings.set("pf2e", "worldClock", {
      ...game.settings.get("pf2e", "worldClock"),
      dateTheme: "AR",
      worldCreatedOn: "2021-03-21T12:00:00Z",
    }),
  );
}

async function pickCalistril(editor, from) {
  await editor.getByRole("button", { name: "Choose From date" }).click();
  const wheel = editor.page().getByRole("dialog", { name: "Choose From date" });
  const month = wheel.getByRole("spinbutton", { name: "Month" });
  await expect(month).toHaveAttribute("aria-valuetext", "Pharast");
  await month.press("ArrowUp");
  await wheel.getByRole("button", { name: "Done" }).click();
  await expect(from).toHaveValue(/^15 Calistril \d+$/);
}
