import { captureManagerUI } from "./manager.js";
import { expect } from "./world.js";

export function divider(manager, index = 0) {
  return manager.getByRole("separator").nth(index);
}

export async function dividerWidth(manager, index = 0) {
  return Number(await divider(manager, index).getAttribute("aria-valuenow"));
}

async function startDrag(page, grip) {
  const { x, y, width, height } = await grip.boundingBox();
  const point = { x: x + width / 2, y: y + height / 2 };
  await page.mouse.move(point.x, point.y);
  await page.mouse.down();
  return point;
}

async function verifyDrag(manager, page, info) {
  const grip = divider(manager);
  const farGrip = divider(manager, 1);
  const farPosition = (await farGrip.boundingBox()).x;
  const starting = await dividerWidth(manager);
  const maximum = Number(await grip.getAttribute("aria-valuemax"));
  const { x, y } = await startDrag(page, grip);
  await page.mouse.move(x + 24, y);
  await expect(grip).toHaveAttribute("aria-valuenow", String(starting + 24));
  await captureManagerUI(page, info, "workspace-divider-drag");
  await page.mouse.move(x - 600, y);
  await expect(grip).toHaveAttribute("aria-valuenow", "412");
  await page.mouse.move(x + 600, y);
  await expect(grip).toHaveAttribute("aria-valuenow", String(maximum));
  expect((await farGrip.boundingBox()).x).toBe(farPosition);
  await page.mouse.up();
  await expect(manager.locator("[data-pane-sizing]")).toBeHidden();
  await expect(grip).toHaveAttribute("aria-valuenow", String(maximum));
  const point = await startDrag(page, grip);
  await page.mouse.move(point.x - 48, point.y);
  await expect(grip).toHaveAttribute("aria-valuenow", String(maximum - 48));
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(grip).toHaveAttribute("aria-valuenow", String(maximum));
  await expect(manager.locator("[data-pane-sizing]")).toBeHidden();
}

async function verifyKeyboardAndEntry(manager, page, info) {
  const grip = divider(manager);
  await grip.press("Home");
  await expect(grip).toHaveAttribute("aria-valuenow", "412");
  const composer = manager.locator('[data-manager-panel="compose"]');
  expect(await composer.evaluate((panel) => panel.scrollWidth <= panel.clientWidth)).toBe(true);
  await grip.press("ArrowRight");
  await expect(grip).toHaveAttribute("aria-valuenow", "428");
  await grip.press("ArrowLeft");
  await expect(grip).toHaveAttribute("aria-valuenow", "412");
  await grip.press("End");
  await expect(grip).toHaveAttribute("aria-valuenow", await grip.getAttribute("aria-valuemax"));
  await captureManagerUI(page, info, "workspace-divider-keyboard");
  const popover = manager.getByRole("dialog", { name: "Resize Compose and Places" });
  await grip.press("Enter");
  const input = popover.getByRole("spinbutton", { name: "Compose width (px)" });
  await expect(input).toBeFocused();
  await input.press("Escape");
  await expect(grip).toBeFocused();
  await grip.click();
  await expect(input).toBeFocused();
  await input.fill("470");
  await captureManagerUI(page, info, "workspace-divider-exact-width");
  await popover.getByRole("button", { name: "Apply" }).click();
  await expect(grip).toBeFocused();
  await expect(grip).toHaveAttribute("aria-valuetext", "470 pixels");
}

async function verifyTouch(manager, page) {
  const grip = divider(manager);
  const { x, y, width, height } = await grip.boundingBox();
  const point = { x: x + width / 2, y: y + height / 2 };
  const session = await page.context().newCDPSession(page);
  try {
    await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
    await session.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ ...point, x: point.x + 26 }],
    });
    await expect(grip).toHaveAttribute("aria-valuenow", "496");
    await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect(grip).toHaveAttribute("aria-valuenow", "496");
    await expect(manager.locator("[data-pane-sizing]")).toBeHidden();
  } finally {
    await session.detach();
  }
}

export async function verifyDivider(manager, gm, info) {
  const grip = divider(manager);
  await expect(grip).toHaveAttribute("aria-orientation", "vertical");
  await expect(grip).toHaveAttribute("aria-controls", "adventurers-ledger-workspace-compose");
  await verifyDrag(manager, gm, info);
  await verifyKeyboardAndEntry(manager, gm, info);
  await verifyTouch(manager, gm);
}
