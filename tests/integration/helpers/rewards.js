export async function fillRewards(composer, lines) {
  await composer.locator("[data-rewards] > summary").click();
  for (const [index, [source, amount]] of lines.entries()) {
    const row = composer.locator("[data-reward-lines] > div").nth(index);
    if (typeof source === "string") {
      await composer.getByRole("button", { name: "Add currency reward" }).click();
      await row.getByLabel("Currency definition").selectOption({ label: source });
    } else {
      await composer.getByRole("button", { name: "Add item or effect reward" }).click();
      await row.getByLabel("Item or effect UUID").fill(source.uuid);
    }
    await row.getByLabel("Reward quantity").fill(String(amount));
  }
}
