import { test as base, expect } from "@playwright/test";
import { markerUrl, startServer, worldId } from "../../../tools/integration/server.mjs";

async function join(page, server, name) {
  const marker = await page.request.get(server.origin + markerUrl);

  expect(marker.ok()).toBe(true);
  expect(await marker.text()).toBe(server.directory);
  await page.goto(server.origin + "/join");
  await page.locator('select[name="userId"]').selectOption({ label: name });
  await page.locator('button[name="join"]').click();
  await gameReady(page);
  expect(
    await page.evaluate(() => ({
      world: game.world.id,
      name: game.user.name,
      isGM: game.user.isGM,
    })),
  ).toEqual({ world: worldId, name, isGM: ["Gamemaster", "Relief GM"].includes(name) });

  const userSetup = page.getByRole("heading", { name: `User Configuration: ${name}` });

  if (await userSetup.isVisible()) {
    await userSetup.locator("..").getByRole("button", { name: "Close Window" }).press("Enter");
  }
}

async function openPage(context, server, name) {
  const page = await context.newPage();
  // Foundry repeats this permanent toolbar overlay on every software-rendered reload.
  const graphicsWarning = page
    .locator("#notifications .notification.warning.permanent")
    .filter({ hasText: "Your web browser does not have hardware acceleration enabled" });

  await page.addLocatorHandler(graphicsWarning, (warning) =>
    warning.evaluate((node) => node.click()),
  );
  await join(page, server, name);

  return page;
}

export async function gameReady(page) {
  // Loading a world after joining or reloading is separate from UI action timing.
  await page.waitForFunction(() => globalThis.game?.ready, null, { timeout: 60_000 });
}

async function setup(gm, moduleIds, inspectStarter) {
  await gm.evaluate(async (ids) => {
    const modules = Object.fromEntries(ids.map((id) => [id, true]));

    await game.settings.set("core", "moduleConfiguration", {
      "adventurers-ledger": true,
      ...modules,
    });
    await foundry.documents.User.createDocuments([
      { name: "Payer", role: CONST.USER_ROLES.PLAYER },
      { name: "Bystander", role: CONST.USER_ROLES.PLAYER },
    ]);
    await foundry.documents.Scene.create({ name: "Invoice Test Scene", active: true });
  }, moduleIds);
  await gm.reload();
  await gameReady(gm);
  await gm.waitForFunction(() => game.modules.get("adventurers-ledger")?.api && canvas.ready);
  if (!inspectStarter)
    await gm.evaluate(() => game.settings.set("adventurers-ledger", "starterDismissed", true));
}

export const test = base.extend({
  systemId: ["dnd5e", { option: true }],
  inspectStarter: [false, { option: true }],
  inspectReceipts: [false, { option: true }],
  withCalendaria: [false, { option: true }],
  withReborn: [false, { option: true }],
  withTimekeeping: [false, { option: true }],
  withMini: [false, { option: true }],
  server: [
    async ({ systemId, withCalendaria, withReborn, withTimekeeping, withMini }, use, testInfo) => {
      // PF2e opens its compendium databases before the server starts accepting requests.
      const readiness = ["pf2e", "sf2e"].includes(systemId)
        ? 300
        : testInfo.config.workers === 1
          ? 60
          : 120;
      const server = await startServer(30087 + testInfo.parallelIndex, readiness, systemId, {
        withCalendaria,
        withReborn,
        withTimekeeping,
        withMini,
      });

      try {
        await use(server);
      } finally {
        await server.stop();
        await testInfo.attach("server-log", { body: server.log(), contentType: "text/plain" });
      }
    },
    // Staging a complete PF2e system can take over eight minutes under parallel I/O.
    // Budget ten minutes for staging plus the full five-minute readiness check.
    { timeout: 900_000 },
  ],
  world: [
    async ({ browser, server, inspectReceipts, inspectStarter }, use, testInfo) => {
      const contexts = [];
      const errors = [];

      async function open(name) {
        const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });

        contexts.push(context);
        context.on("page", (page) => {
          page.on("pageerror", (error) => errors.push(`${name}: ${error.stack}`));
        });

        return openPage(context, server, name);
      }

      try {
        const gm = await open("Gamemaster");

        await setup(gm, server.modules, inspectStarter);
        if (!inspectReceipts) {
          const close = gm.locator("[data-delivery-close]");

          await gm.addLocatorHandler(close, () => close.click());
        }
        await use({ gm, open, rejoin: (page, name) => join(page, server, name) });
      } finally {
        await Promise.all(contexts.map((context) => context.close()));
        await testInfo.attach("browser-errors", {
          body: errors.join("\n"),
          contentType: "text/plain",
        });
        expect(errors).toEqual([]);
      }
    },
    { timeout: 180_000 },
  ],
});

export { expect };
