import { expect } from "@playwright/test";

export async function expectComposerToFillPane(composer) {
  const form = composer.locator(".invoices-compose");
  const unusedWidth = () =>
    form.evaluate((element) => {
      const formWidth = element.getBoundingClientRect().width;
      const mountWidth = element.parentElement.parentElement.getBoundingClientRect().width;
      return Math.abs(mountWidth - formWidth);
    });
  await expect.poll(unusedWidth).toBeLessThan(2);
  await expect
    .poll(() => form.evaluate((element) => element.scrollWidth - element.clientWidth))
    .toBeLessThan(2);
}

export async function chooseRecipient(composer, actorId, recipientId) {
  const picker = composer.locator("[data-recipient-picker]:visible");
  const user = recipientId
    ? picker.locator(`[data-recipient-user="${recipientId}"]`)
    : picker.locator('[data-recipient-name="Payer"]');
  const choice = user.locator(`[data-recipient-pair][data-actor-id="${actorId}"]`);
  await choice.waitFor({ state: "attached" });
  if (await choice.isVisible()) return choice.check();
  await user.locator("[data-recipient-more]").click();
  const dialog = picker.locator("[data-roster-dialog]");
  await dialog.locator(`input[data-actor-id="${actorId}"]`).check();
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
}

export async function checkSearchPlacement(host, search, width) {
  const switches = await host.locator(".invoices-recipient-toolbar__filters").boundingBox();
  const field = await search.boundingBox();
  if (width === 1360) {
    expect(field.x).toBeGreaterThan(switches.x + switches.width);
    expect(field.y + field.height / 2).toBeCloseTo(switches.y + switches.height / 2, 0);
  } else {
    expect(field.y).toBeGreaterThan(switches.y + switches.height);
  }
}
