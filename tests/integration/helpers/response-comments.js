import { closeLedger } from "./manager.js";
import { expect } from "./world.js";

export async function reloadWhisperHistory(gm, comment, actor) {
  await gm.reload();
  await gm.waitForFunction(() => game.ready);
  await gm.locator('#sidebar-tabs [data-tab="chat"]').click();
  await gm.evaluate(() => ui.sidebar.expand());

  const whisper = gm.locator(".invoices-invoice-response-whisper").filter({ hasText: comment });

  await whisper.getByRole("button", { name: "Open history entry" }).click();

  const record = gm.locator('[data-manager-panel="history"] .invoices-history-record');

  await expect(record).toHaveAttribute("data-invoice-status", "denied");
  await expect(record.locator(".invoices-history-response-comment")).toHaveText(comment);
  await expect(record.getByText(actor, { exact: true }).first()).toBeVisible();
  await closeLedger(gm);
}
