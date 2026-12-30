import { test, expect } from "../helpers/world.js";
import { sizeComposePane } from "../helpers/compose-pane.js";
import { openManager } from "../helpers/manager.js";

export async function guidedPane(gm, width) {
  const app = await openManager(gm, { guided: true });
  const host = app.locator('[data-manager-panel="compose"]:visible [data-transaction]');
  await gm.setViewportSize({ width: Math.max(1440, width + 210), height: 2200 });
  await sizeComposePane(host, width);
  await host.evaluate((node) =>
    foundry.applications.instances
      .get(node.closest(".application").id)
      .setPosition({ height: 2050 }),
  );
  return host;
}

export async function capture(host, name) {
  await host.screenshot({ path: test.info().outputPath(name + ".png") });
  expect(await host.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThan(2);
}
