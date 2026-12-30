import {
  addServiceCurrency,
  chooseServiceImage,
  openCatalog,
  saveEntry,
  serviceDescription,
} from "../helpers/catalog.js";
import { matchPaneWidth } from "../helpers/place-detail.js";
import { expect, test } from "../helpers/world.js";

const original = "icons/environment/settlement/tavern.webp";
const replacement = "icons/svg/book.svg";
const title = "Guild courier delivery";

async function checkPreview(form, path, info, width) {
  const trigger = form.getByRole("button", { name: "Preview Service artwork" });
  if (width === 452) await trigger.press("Enter");
  else await trigger.click();
  const popout = form.page().locator(".image-popout");
  await expect(popout.locator(".window-title")).toHaveText(title);
  await expect(popout.locator("figure img")).toHaveAttribute("src", path);
  await info.attach(`Native preview at ${width}`, {
    body: await popout.screenshot(),
    contentType: "image/png",
  });
  const close = popout.getByRole("button", { name: "Close Window", exact: true });
  if (width === 452) await close.press("Enter");
  else await close.click();
  await expect(trigger).toBeFocused();
  if (width === 452) {
    await expect(trigger).toHaveCSS("outline-style", "solid");
    await expect(trigger).toHaveCSS("outline-width", "2px");
  }
  const file = info.outputPath(`thumbnail-${width}.png`);
  const bounds = await trigger.boundingBox();
  const clip = {
    x: bounds.x - 4,
    y: bounds.y - 4,
    width: bounds.width + 8,
    height: bounds.height + 8,
  };
  await form.page().screenshot({ path: file, clip });
  await info.attach(`Thumbnail at ${width}`, { path: file, contentType: "image/png" });
}

async function createService(pane, info) {
  await pane.getByRole("button", { name: "New Service", exact: true }).click();
  const form = pane.locator("[data-catalog-fields]").locator("..");
  await expect(form.getByRole("button", { name: "Preview Service artwork" })).toHaveCount(0);
  await form.getByLabel("Name", { exact: true }).fill(title);
  await chooseServiceImage(form, original);
  await checkPreview(form, original, info, 1000);
  await serviceDescription(form).fill("Deliver a parcel.");
  await addServiceCurrency(form, "gp", "1");
  await saveEntry(form);
  return form;
}

test("INV-C04 Service artwork previews the draft and restores editor focus", async ({
  world,
}, info) => {
  test.setTimeout(120_000);
  const ledger = await openCatalog(world.gm);
  const pane = ledger.locator("[data-manager-panel=catalog]");
  await matchPaneWidth(pane, world.gm, 1000);
  const form = await createService(pane, info);
  const edit = pane
    .locator("[data-service-card]")
    .filter({ hasText: title })
    .getByRole("button", { name: "Edit", exact: true });
  await edit.click();
  await matchPaneWidth(pane, world.gm, 452);
  await chooseServiceImage(form, replacement);
  await checkPreview(form, replacement, info, 452);
  await form.getByRole("button", { name: "Cancel", exact: true }).click();
  await world.gm.getByRole("button", { name: "Discard changes" }).click();
  await edit.click();
  await expect(form.locator("[data-service-image-preview]")).toHaveAttribute("src", original);
  await chooseServiceImage(form, replacement);
  await saveEntry(form);
  await edit.click();
  await expect(form.locator("[data-service-image-preview]")).toHaveAttribute("src", replacement);
});
