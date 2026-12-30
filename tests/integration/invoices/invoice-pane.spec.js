import { compose, saved, seedActor } from "../helpers/invoice.js";
import { expect, test } from "../helpers/world.js";
import { compareWidth } from "../helpers/pane-width.js";
import { chooseRecipient } from "../helpers/recipients.js";
import { captureUI } from "../helpers/evidence.js";

const panel = "[data-manager-panel]:visible:has(> [data-issued-id])";
const reviewPage = ".invoices-review-page";

test("Review edits the alert without sending, then notification opens a partial payment", async ({
  world,
}, info) => {
  const { gm, open } = world;
  const payer = await open("Payer");
  const seed = await seedActor(gm);
  const description = "Bridge toll";
  const draft = await compose(gm, { ...seed, description, amount: 25 });

  await expect(draft.locator("[data-player-alert] input[value=notify]")).toBeChecked();

  const review = gm.locator(reviewPage);

  await draft.locator("[data-custom-preview]").click();
  await expect(review.locator("[data-charge-ratio]")).toHaveText("25/20");
  await review.locator("[data-player-alert] input[value=open]").check();
  await review.locator("[data-action=back]").click();
  await expect(draft.locator("[data-player-alert] input[value=open]")).toBeChecked();
  expect(await saved(gm, seed.actorId, description)).toMatchObject({ id: null });
  await draft.locator("[data-custom-preview]").click();
  await review.locator("[data-player-alert] input[value=notify]").check();
  await cleanScreen(gm);
  await captureUI(gm, info, "review-page");
  await review.locator("[data-action=issue]").click();
  await expect(payer.locator("[data-invoice-banner]")).toBeVisible();
  await expect(payer.locator(panel)).toHaveCount(0);
  await payer.locator("[data-invoice-banner] [data-notice-view]").click();
  await checkPartial(payer, info);
  await expect
    .poll(() => saved(gm, seed.actorId, description))
    .toMatchObject({ status: "partial", balance: 19 });
});

async function checkPartial(payer, info) {
  const invoice = payer.locator(panel);

  await expect(invoice).toHaveAttribute("data-manager-panel", "pending");
  await expect(invoice.locator("[data-issued-id] [data-card-collection]")).toHaveText("Pending");

  const field = invoice.locator("[data-contribution-picker] [data-coin-part]").first();

  await expect(invoice.locator("[data-action=accept]")).toBeDisabled();
  await invoice.locator("[data-choose-payment]").click();
  await expect(field).toBeFocused();
  await expect(invoice.locator("[data-action=contribute]")).toBeDisabled();
  await field.fill("21");
  await expect(invoice.locator("[data-action=contribute]")).toBeDisabled();
  await field.fill("1");
  await expect(invoice.locator("[data-payment-feedback]")).toContainText("24");
  await invoice.locator("[data-cancel-payment]").click();
  await expect(invoice.locator("[data-choose-payment]")).toBeFocused();
  await invoice.locator("[data-choose-payment]").click();
  await expect(field).toHaveValue("0");
  await field.fill("1");
  await cleanScreen(payer);
  await captureUI(payer, info, "partial-payment");
  await compareWidth(invoice, info, 412, 1, "narrow-payment");
  await expect(field).toHaveValue("1");
  await invoice.locator("[data-action=contribute]").click();
}

async function cleanScreen(page) {
  await page
    .locator("#notifications .notification")
    .filter({ hasText: /no Token in this Scene|screen resolution/i })
    .evaluateAll((notes) => notes.forEach((note) => note.click()));
}

test("Direct open respects an active response and preserves drafts per invoice", async ({
  world,
}, info) => {
  const { gm, open } = world;
  const payer = await open("Payer");
  const seed = await seedActor(gm);
  const send = async (description) => {
    const draft = await compose(gm, { ...seed, description, amount: 5 });

    await draft.locator("[data-player-alert] input[value=open]").check();
    await draft.locator("[data-direct-delivery]").click();
  };

  await send("Bridge toll");

  const invoice = payer.locator(panel);
  const comment = invoice.locator("[data-response-comment]");

  await expect(invoice.locator("[data-issued-id] h2")).toHaveText("Bridge toll");
  await expect(payer.locator("[data-invoice-banner]")).toHaveCount(0);
  await comment.fill("Please wait");
  await send("Stable and feed");
  await expect(payer.locator("[data-invoice-banner]")).toBeVisible();
  await expect(comment).toBeFocused();
  await expect(comment).toHaveValue("Please wait");
  await cleanScreen(payer);
  await captureUI(payer, info, "arrival");
  await payer.locator("[data-notice-dismiss]").click();
  await verifySwitch(payer, comment);
  await invoice.locator("[data-action=accept]").click();
  await expect
    .poll(() => saved(gm, seed.actorId, "Bridge toll"))
    .toMatchObject({ status: "paid", balance: 15 });
});

test("Shared review opens in both Ledgers and settles through the approval control", async ({
  world,
}, info) => {
  const { gm, open } = world;
  const payer = await open("Payer");
  const first = await seedActor(gm);
  const other = await seedActor(gm);
  const draft = await compose(gm, {
    ...first,
    description: "Dinner at the Kingfisher",
    amount: 20,
  });

  await chooseRecipient(draft, other.actorId, other.payerId);
  await draft.locator('[data-delivery="shared"]').click();
  await draft.locator("[data-player-alert] input[value=open]").check();
  await draft.locator("[data-custom-preview]").click();

  const review = gm.locator(reviewPage);

  await expect(review.locator("[data-shared-preview]")).toBeVisible();
  await review.locator("[data-action=issue]").click();

  const shared = payer.locator(panel).locator("[data-shared-root]");

  await expect(shared).toBeVisible();
  await expect(gm.locator(panel).locator("[data-shared-root]")).toBeVisible();
  await cleanScreen(gm);
  await cleanScreen(payer);
  await compareWidth(gm.locator(panel), info, 1156, 1, "gm-shared");
  await captureUI(payer, info, "player-shared");
  await shared.locator("[data-shared-action=approve]").click();
  await expect(shared).toHaveAttribute("data-stage", "paid", { timeout: 30000 });
});

async function verifySwitch(payer, comment) {
  await payer.locator(panel).locator("[data-issued-id] [data-card-collection]").click();

  const pending = payer.locator('[data-manager-panel="pending"]');

  await pending
    .locator("[data-history-open]")
    .filter({ hasText: "Stable and feed" })
    .first()
    .click();
  await expect(comment).toHaveValue("");
  await payer.locator(panel).locator("[data-issued-id] [data-card-collection]").click();
  await pending.locator("[data-history-open]").filter({ hasText: "Bridge toll" }).first().click();
  await expect(comment).toHaveValue("Please wait");
}

test("A private whisper opens the pending record and Back returns to the selected card", async ({
  world,
}, info) => {
  const { gm, open } = world;
  const payer = await open("Payer");
  const other = await open("Bystander");
  const seed = await seedActor(gm);
  const draft = await compose(gm, { ...seed, description: "Private toll", amount: 5 });

  await draft.locator("[data-direct-delivery]").click();
  await payer.locator("[data-notice-dismiss]").click();
  await expect(other.locator("[data-invoice-banner]")).toHaveCount(0);
  await verifyWhisper(gm, seed.payerId);
  await expect(other.locator("[data-invoice-whisper]")).toHaveCount(0);
  await payer.locator('#sidebar-tabs [data-tab="chat"]').click();
  await payer.evaluate(() => ui.sidebar.expand());
  await payer.locator("[data-invoice-whisper] [data-notice-view]").first().click();
  await expect(payer.locator(panel).locator("[data-issued-id] h2")).toHaveText("Private toll");
  await expect(payer.locator("[data-manager-panel]:visible")).toHaveCount(1);
  await payer.locator(panel).locator("[data-issued-id] [data-card-collection]").click();

  const card = payer.locator('[data-manager-panel="pending"] [data-history-open]').first();

  await card.press("Enter");

  const invoice = payer.locator(panel);

  await expect(invoice.locator("[data-issued-id] h2")).toBeFocused();
  await compareWidth(invoice, info, 1060, 1, "wide-invoice");
  await compareWidth(invoice, info, 412, 1, "narrow-invoice");
  await invoice.locator("[data-issued-id] [data-card-collection]").click();
  await expect(card).toBeFocused();
});

async function verifyWhisper(gm, recipient) {
  const deliveries = () =>
    gm.evaluate(() =>
      game.messages
        .filter((message) => message.getFlag("adventurers-ledger", "arrival"))
        .map((message) => ({
          content: message.content,
          whisper: message.whisper,
          sound: message.sound,
        })),
    );

  await expect.poll(deliveries).toHaveLength(1);

  const [notice] = await deliveries();

  expect(notice.whisper).toEqual([recipient]);
  expect(notice.content).not.toContain("Private toll");
  expect(notice.sound).toBeFalsy();
}
