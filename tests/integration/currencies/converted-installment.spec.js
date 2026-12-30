import { narrowInvoice } from "../helpers/pane-width.js";
import { test, expect, gameReady } from "../helpers/world.js";
import {
  historyRecord,
  compose,
  incoming,
  issue,
  sendOneOff,
  saved,
  seedActor,
} from "../helpers/invoice.js";

const CAPTURE_HEIGHT = 2600;
const RECORD_HEIGHT = 2400;

async function captureRecord(record, path) {
  const page = record.page();

  await page.setViewportSize({ width: page.viewportSize().width, height: CAPTURE_HEIGHT });
  await narrowInvoice(record, 412, RECORD_HEIGHT);
  await expect(record).toBeInViewport({ ratio: 0.999 });
  await record.screenshot({
    path,
    animations: "disabled",
    style: "#tooltip,#notifications{visibility:hidden}",
  });
}

async function configure(gm, open, description) {
  const seed = await seedActor(gm);

  await gm.evaluate(
    (id) =>
      game.actors
        .get(id)
        .update({ "system.currency.gp": 5 })
        .then(() => true),
    seed.actorId,
  );

  const player = await open("Payer");

  await issue(gm, seed, description, 5);

  const invoice = incoming(player);

  await invoice.locator("[data-choose-payment]").click();

  const parts = invoice.locator("[data-coin-part]");

  await expect(parts).toHaveCount(3);
  await parts.first().fill("6");
  await expect(invoice.locator("[data-action=contribute]")).toBeDisabled();
  await parts.first().fill("2");
  await parts.nth(1).fill("5");

  return { seed, invoice, player };
}

test("Two installments preserve exact change, the remaining balance and both receipts", async ({
  world: { gm, open },
}, info) => {
  const description = "Split fare";
  const { seed, invoice, player } = await configure(gm, open, description);
  const state = () => saved(gm, seed.actorId, description);

  await expect(invoice.locator("[data-wallet-paid]")).toHaveText("3 gp");
  await expect(invoice.locator("[data-wallet-change]")).toHaveText("5 sp");
  await expect(invoice.locator("[data-wallet-after] img")).toHaveCount(2);
  await expect(invoice.locator("[data-wallet-after]")).toHaveText("2 gp + 5 sp");
  await captureRecord(invoice, info.outputPath("installment.png"));
  await invoice.locator("[data-action=contribute]").click();
  await expect.poll(state).toMatchObject({ status: "partial", balance: 2 });

  const first = await historyRecord(gm);

  await expect(first.locator("[data-wallet-change]")).toHaveText("5 sp");
  await expect(first.locator("[data-history-policy]")).toContainText("1 gp = 10 sp");
  await player.reload();
  await gameReady(player);
  await player.locator("[data-invoice-manager]").click();
  await player.locator('[data-manager-panel="pending"] [data-history-open]').first().click();
  await expect(invoice.locator("[data-payment-tip]")).toHaveCount(0);
  await expect(invoice.locator("[data-wallet-paid]")).toHaveText("2 gp + 5 sp");
  await invoice.locator("[data-action=accept]").click();
  await expect.poll(state).toMatchObject({ status: "paid", balance: 0 });
  await confirmReceipts(gm, info);
});

async function confirmReceipts(gm, info) {
  const record = await historyRecord(gm);

  await expect(record.locator("[data-wallet-paid]")).toHaveText(["3 gp", "2 gp + 5 sp"]);
  await expect(record.locator("[data-wallet-change]").first()).toHaveText("5 sp");
  await captureRecord(record, info.outputPath("receipts.png"));
}

test("An exact-only installment blocks overpayment and accepts a smaller exact offer", async ({
  world: { gm, open },
}) => {
  const seed = await seedActor(gm);
  const player = await open("Payer");
  const description = "Exact installments";
  const form = await compose(gm, { ...seed, description, amount: 5 });

  await gm.locator("[data-quote-policy]").click();
  await gm.getByRole("checkbox", { name: "Allow change" }).uncheck();
  await gm.locator("dialog [data-apply]:visible").click();
  await sendOneOff(form);

  const invoice = incoming(player);

  await invoice.locator("[data-choose-payment]").click();

  const parts = invoice.locator("[data-coin-part]");

  await parts.first().fill("2");
  await parts.nth(1).fill("5");
  await expect(invoice.locator("[data-action=contribute]")).toBeDisabled();
  await expect(invoice.locator("[data-wallet]")).toContainText("Exact coins needed");
  await parts.nth(1).fill("0");
  await invoice.locator("[data-action=contribute]").click();
  await expect
    .poll(() => saved(gm, seed.actorId, description))
    .toMatchObject({ status: "partial", balance: 18 });
});
