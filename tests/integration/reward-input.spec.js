import { test, expect } from "./helpers/world.js";
import { addParameter, addServiceCurrency, saveEntry } from "./helpers/catalog.js";
import { openManager } from "./helpers/manager.js";
import { incoming, seedActor } from "./helpers/invoice.js";
import { chooseRecipient } from "./helpers/recipients.js";
import { selectPlaceService } from "./helpers/place-switch.js";
import { backToEdit, expectCharge, transactionReview } from "./helpers/review.js";
import { matchPaneWidth } from "./helpers/place-detail.js";

function silver(host) {
  return host.locator('[data-rewards] [data-currency-label="sp"]');
}

async function author(ledger, info) {
  await ledger.getByRole("button", { name: "Services", exact: true }).click();
  await ledger.getByRole("button", { name: "New Service" }).click();
  const form = ledger.getByRole("form", { name: "New Service" });
  await form.getByLabel("Name", { exact: true }).fill("Guild courier");
  await addParameter(form, "parcels", "number");
  await addParameter(form, "note", "text");
  await addServiceCurrency(form, "gp", "@parcels");
  await silver(form).pressSequentially("@note");
  await form.getByRole("button", { name: "Create service", exact: true }).click();
  await expect(silver(form)).toHaveAttribute("aria-invalid", "true");
  await silver(form).fill("@parcels");
  await saveEntry(form);
  await ledger.locator("[data-service-edit]").click();
  const edit = ledger.locator("[data-catalog-fields]").locator("..");
  await expect(silver(edit)).toHaveValue("@parcels");
  await matchPaneWidth(ledger.locator("[data-manager-panel=catalog]:visible"), ledger.page(), 1000);
  await edit.locator("[data-rewards]").screenshot({ path: info.outputPath("service.png") });
  await edit.getByRole("button", { name: "Add variation", exact: true }).click();
  const editor = edit.locator(".invoices-variation-editor");
  await editor.getByLabel("Name", { exact: true }).fill("Express");
  await custom(editor, info, 452);
  await editor.getByRole("button", { name: "Save changes" }).click();
  await saveEntry(edit);
}

async function custom(editor, info, width) {
  await editor.locator("[data-variation-mode=rewards]").selectOption("custom");
  await expect(silver(editor)).toHaveValue("@parcels");
  await silver(editor).fill("@missing");
  await editor.locator("[data-variation-apply]").click();
  await expect(silver(editor)).toBeFocused();
  await expect(editor.locator("[data-rewards] [data-precision-feedback]")).toContainText(
    "Number input",
  );
  await silver(editor).fill("@pa");
  await editor.locator("[data-rewards] [data-option=parcels]").click();
  await expect(silver(editor)).toHaveValue("@parcels");
  const viewport = editor.page().viewportSize();
  await matchPaneWidth(
    editor.locator("xpath=ancestor::*[@data-manager-panel][1]"),
    editor.page(),
    width,
  );
  await editor
    .locator("[data-rewards]")
    .screenshot({ path: info.outputPath("override-" + width + ".png") });
  await editor.page().setViewportSize(viewport);
}

async function quote(ledger, actorId, info) {
  await ledger.locator("[data-service-card] h3 button").click();
  await ledger.getByRole("button", { name: "Express", exact: true }).click();
  await ledger.getByRole("button", { name: "Start transaction for Express" }).click();
  const form = ledger.locator("[data-manager-panel=compose]:visible");
  await chooseRecipient(form, actorId);
  await expect(silver(form)).toHaveValue("");
  const count = form.getByLabel("parcels", { exact: true });
  await count.fill("3");
  await expect(silver(form)).toHaveValue("3");
  await silver(form).fill("8");
  await count.fill("4");
  await expect(silver(form)).toHaveValue("8");
  await form.getByRole("button", { name: "Restore original rewards" }).click();
  await expect(silver(form)).toHaveValue("4");
  await count.fill("");
  await expect(silver(form)).toHaveValue("");
  await form.getByLabel("note", { exact: true }).fill("Rush");
  await reviewAmounts(form, info);
  await transactionReview(form).getByRole("button", { name: "Send to 1 recipient" }).click();
  await expect(form).toBeHidden();
}

async function reviewAmounts(form, info) {
  const count = form.getByLabel("parcels", { exact: true });
  await count.fill("0");
  const review = form.getByRole("button", { name: "Review transaction" });
  await review.click();
  await expect(count).toHaveAttribute("aria-invalid", "true");
  for (const amount of [3, 4]) {
    await count.fill(String(amount));
    await expect(silver(form)).toHaveValue(String(amount));
    await expect(form.locator('[data-catalog-prices] [data-currency-label="gp"]')).toHaveValue(
      String(amount),
    );
    await expect(form.locator("[data-restore-terms]:visible")).toHaveCount(0);
    await form
      .locator(".invoices-transaction-terms")
      .screenshot({ path: info.outputPath("live-" + amount + ".png") });
    await review.click();
    await expectCharge(form, amount);
    await expect(transactionReview(form).locator(".invoices-reward-indicator")).toContainText(
      String(amount),
    );
    await transactionReview(form).screenshot({
      path: info.outputPath("preview-" + amount + ".png"),
    });
    if (amount === 3) {
      await backToEdit(form);
      await expect(transactionReview(form)).toBeHidden();
    }
  }
}

async function place(ledger, info) {
  await ledger.getByRole("button", { name: "Places", exact: true }).click();
  await ledger.getByRole("button", { name: "New Place", exact: true }).click();
  const form = ledger.getByRole("form", { name: /^(New|Edit) Place$/ });
  await form.getByLabel("Name", { exact: true }).fill("Guild hall");
  await selectPlaceService(form, "Guild courier");
  await form.locator("[data-place-disclosure]").click();
  await form.getByRole("button", { name: "Edit Express" }).click();
  await form.page().locator(".invoices-draft-dialog [value=save]").click();
  const editor = form.locator(".invoices-variation-editor");
  await custom(editor, info, 1072);
  await editor.getByRole("checkbox", { name: /Secret reward.*sp$/ }).check();
  await editor.locator("[data-variation-apply]").click();
  await saveEntry(form);
  await ledger.getByRole("button", { name: /^Guild hall/ }).click();
  await ledger.getByRole("button", { name: "Edit Guild hall" }).click();
  await ledger.locator("[data-place-disclosure]").click();
  await ledger.getByRole("button", { name: "Edit Express" }).click();
  await expect(ledger.locator("[data-variation-mode=rewards]:visible")).toHaveValue("custom");
  await expect(
    ledger
      .locator(".invoices-variation-editor:visible")
      .getByRole("checkbox", { name: /Secret reward.*sp$/ }),
  ).toBeChecked();
  await expect(silver(ledger.locator(".invoices-variation-editor:visible"))).toHaveValue(
    "@parcels",
  );
}

test("Number rewards survive Service and Place edits and resolve again on review", async ({
  world,
}, info) => {
  const { actorId } = await seedActor(world.gm);
  const ledger = await openManager(world.gm);
  await author(ledger, info);
  const payer = await world.open("Payer");
  await quote(ledger, actorId, info);
  await place(ledger, info);
  const popup = incoming(payer);
  await expect(popup.locator(".invoices-reward-indicator")).toContainText("+4");
  await popup.getByRole("button", { name: "Pay full balance" }).click();
  await expect
    .poll(() => world.gm.evaluate((id) => game.actors.get(id).system.currency.sp, actorId))
    .toBe(4);
});
