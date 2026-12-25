export async function openComposePane(gm) {
  await gm.evaluate(() =>
    game.modules
      .get("adventurers-ledger")
      .api.openComposer()
      .then(() => true),
  );
  const pane = gm.locator('[data-manager-panel="compose"]:visible').first();
  await pane.locator("[data-compose-view=full]").check();
  return pane;
}

export async function sizeComposePane(locator, width) {
  await locator.evaluate((element, pixels) => {
    const panel = element.closest('[data-manager-panel="compose"]');
    const app = panel.closest(".application");
    foundry.applications.instances.get(app.id).setPosition({
      left: 0,
      top: 0,
      width: Math.max(840, pixels + 70),
    });
    panel.style.boxSizing = "border-box";
    panel.style.inlineSize = pixels + "px";
    panel.style.minInlineSize = pixels + "px";
    panel.style.maxInlineSize = pixels + "px";
    panel.style.padding = "0";
  }, width);
}
