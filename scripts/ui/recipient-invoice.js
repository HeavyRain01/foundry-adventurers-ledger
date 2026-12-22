import { asCoins } from "../invoices/exchange-terms-core.js";
import { combineAmounts } from "../core/amount.js";
import { chargeProgress } from "../invoices/contribution-core.js";
import { lineIcon } from "./line-icon.js";
import { ownsActor } from "../invoices/foundry-invoices.js";
import { paymentState } from "../invoices/foundry-payment.js";
import { paymentAvailability } from "../invoices/payment-core.js";
import { exchangeAvailability, paymentMix } from "../invoices/exchange-core.js";
import { walletPayment } from "./wallet-payment.js";
import { canPay } from "../invoices/wallet-core.js";
import { coinStep, spendable } from "../core/denominations.js";
import { currentNextInvoice } from "../invoices/recipient-schedule.js";
import {
  cardRewards,
  presentedCatalog,
  hasSecretRewards,
} from "../invoices/reward-visibility-core.js";
import { bindInvoiceSources } from "./invoice-sources.js";
import { observe, translate } from "./dialogs.js";

export { lineIcon };

function chargeRow(row, balance, actor) {
  const enough = balance !== null && balance >= row.remaining;
  const status =
    balance === null
      ? translate("Unavailable")
      : enough
        ? translate("InvoiceEnough")
        : translate("InvoiceShort", {
            amount: combineAmounts(
              row.remaining,
              balance,
              Number.isInteger(balance) ? row.line.precision : 2,
              true,
            ),
          });
  return {
    ...row,
    step: coinStep(row.line.precision),
    sourceUuid: row.line.match?.type === "source" && row.line.match.value,
    maximum: Math.min(row.remaining, spendable(balance ?? 0, row.line.precision)),
    status,
    state: balance === null ? "unknown" : enough ? "enough" : "short",
    icon: lineIcon(row.line, actor),
  };
}

function chargeCoverage(charge, held, mix) {
  const row = { ...charge, balance: held ?? "—" };
  if (!mix || charge.state !== "enough" || held >= charge.remaining) return row;
  if (!mix.status) return { ...row, status: translate("Conversion.Covered") };
  const error = mix.status === "insufficient" ? "Insufficient" : "Conversion.NeedExact";
  return { ...row, status: translate(error), state: "short", blocked: true };
}

export function recipientBalances(invoice) {
  const progress = chargeProgress(invoice)
    .filter((row) => row.remaining > 0)
    .flatMap((row) =>
      row.line.quoted
        ? asCoins(invoice.snapshot.exchange, row.line, row.remaining).map((line) => ({
            line,
            remaining: line.amount,
          }))
        : [row],
    )
    .map((row, index) => ({ ...row, index }));
  return chargeBalances(invoice.snapshot, progress);
}

export function chargeBalances({ actorId, recipientId, exchange }, progress) {
  const actor = game.actors.get(actorId);
  const owner = game.users.get(recipientId);
  const state = ownsActor(actor, owner) ? paymentState(actor) : null;
  const lines = progress.map(({ line, remaining }) => ({ ...line, amount: remaining }));
  const balances = exchangeAvailability(state, lines, exchange);
  const actual = exchange ? paymentAvailability(state, lines) : balances;
  const mix = paymentMix(exchange, lines, state);
  const charges = progress.map((row, index) =>
    chargeCoverage(chargeRow(row, balances[index], actor), actual[index], mix),
  );
  return {
    charges,
    affordable:
      Boolean(state) &&
      charges.every((row) => row.state === "enough") &&
      (!exchange || canPay(state, lines, exchange)),
    state,
  };
}

function addRollIndicators(snapshot, charges, rewards) {
  const plan = snapshot.catalog?.rollPlan;
  if (!plan) return;
  const formulas = new Map(plan.formulas.map(({ name, formula }) => [name, formula]));
  const actor = game.actors.get(snapshot.actorId);
  for (const { name, tender, expression } of plan.charges) {
    charges.push({
      line: tender,
      formula: expression ?? formulas.get(name),
      state: "roll",
      sourceUuid: tender.match?.type === "source" && tender.match.value,
      icon: lineIcon(tender, actor),
    });
  }
  for (const { name, reward, expression } of plan.rewards ?? [])
    rewards.push(
      reward.secret
        ? { sealed: true }
        : { ...reward, formula: expression ?? formulas.get(name), icon: lineIcon(reward) },
    );
}

function displayedCharges(invoice) {
  const { charges, affordable, state } = recipientBalances(invoice);
  const lines = charges.map((coin) => ({ ...coin.line, amount: coin.remaining }));
  const receipt = invoice.status === "paid" ? invoice.payment?.receipt : undefined;
  const price = receipt ? (receipt.terms ?? invoice.snapshot.lines) : lines;
  const wallet = walletPayment(invoice.snapshot, price, state, receipt);
  if (invoice.status === "paid" && hasSecretRewards(invoice)) {
    for (const { line } of chargeProgress(invoice)) {
      charges.push({
        line,
        settled: true,
        icon: lineIcon(line),
        status: translate("HistoryPaid"),
        state: "enough",
      });
    }
  }
  return { charges, affordable, wallet };
}

const withRewardIcon = (line) => (line.sealed ? line : { ...line, icon: lineIcon(line) });

export function recipientContext(invoice, preview = false) {
  const { snapshot } = invoice;
  const asPlayer = preview || !game.user.isGM;
  const catalog = presentedCatalog(invoice, asPlayer);
  const user = game.users.get(snapshot.recipientId);
  const journal = game.journal.get(catalog?.place?.journalId);

  const { charges, affordable, wallet } = displayedCharges(invoice);
  const rewards = cardRewards(invoice, asPlayer).map(withRewardIcon);
  if (preview) addRollIndicators(snapshot, charges, rewards);
  return {
    catalog,
    wallet,
    charges,
    affordable,
    invoiceTitle: snapshot.title || catalog?.service?.name || translate("InvoiceCustom"),
    sourceLabel:
      (catalog || snapshot.title) && translate(catalog ? "InvoiceService" : "InvoiceCustomSource"),
    artwork: snapshot.image || catalog?.variant?.image || catalog?.service?.image,
    journalId: user && journal?.testUserPermission(user, "OBSERVER") && journal.id,
    inputRows: Object.entries(catalog?.inputs ?? {})
      .filter(([name]) => !Object.hasOwn(catalog.itemInputs ?? {}, name))
      .map(([name, input]) => ({ name, value: input })),
    ...scheduleContext(snapshot.series, snapshot.recipientId),
    rewards,
    descriptionViewer: preview ? user : game.user,
  };
}

export function bindRecipientMedia(root, invoice) {
  bindInvoiceSources(root, invoice.snapshot.recipientId);
  const image = root.querySelector("[data-invoice-artwork]");
  image?.addEventListener("click", () => {
    const popup = new foundry.applications.apps.ImagePopout({
      src: image.querySelector("img").getAttribute("src"),
      window: { title: image.title },
    });
    popup.addEventListener("close", () => image.focus(), { once: true });
    observe(popup.render({ force: true }));
  });
  const button = root.querySelector("[data-invoice-journal]");
  button?.addEventListener("click", () => {
    const journal = game.journal.get(button.dataset.invoiceJournal);
    const user = game.users.get(invoice.snapshot.recipientId);
    if (user && journal?.testUserPermission(user, "OBSERVER")) {
      const sheet = journal.sheet;
      sheet.addEventListener?.("close", () => button.focus(), { once: true });
      return observe(sheet.render({ force: true }));
    }
    button.parentElement.focus();
    button.hidden = true;
  });
}

export function scheduleContext(series, recipientId) {
  const schedule = series?.schedule;
  const live = currentNextInvoice(series, recipientId);
  return {
    scheduleDays: schedule?.days,
    occurrenceTime: schedule?.occurrenceTime || schedule?.issued,
    nextLabel: translate(live || !schedule?.planned ? "InvoiceNext" : "InvoicePlanned"),
    nextTime: live || scheduleNext(schedule),
  };
}

function scheduleNext(schedule) {
  return (
    schedule?.planned ||
    translate(schedule?.manual ? "InvoiceUnscheduled" : "InvoiceScheduleUnknown")
  );
}
