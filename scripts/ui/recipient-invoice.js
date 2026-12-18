import { combineAmounts } from "../core/amount.js";
import { chargeProgress } from "../invoices/contribution-core.js";
import { CURRENCY_ICON_FALLBACK, systemCurrencyIcon } from "../invoices/currency-icons-core.js";
import { configuredCurrencyDefinitions } from "../invoices/currency-setting.js";
import { tenderKey } from "../invoices/tender-core.js";
import { ownsActor } from "../invoices/foundry-invoices.js";
import { paymentState } from "../invoices/foundry-payment.js";
import { paymentAvailability } from "../invoices/payment-core.js";
import { currentNextInvoice } from "../invoices/recipient-schedule.js";
import {
  presentedRewards,
  presentedCatalog,
  hasSecretRewards,
} from "../invoices/reward-visibility-core.js";
import { bindInvoiceSources } from "./invoice-sources.js";
import { observe, translate } from "./dialogs.js";

export function lineIcon(line, actor) {
  const configured =
    (line.unit === "currency" || line.kind === "actor") &&
    configuredCurrencyDefinitions().find((tender) => tenderKey(tender) === tenderKey(line));
  const owned =
    line.match &&
    actor?.items.find(
      (item) =>
        item.id === line.match.value || item.getFlag("core", "sourceId") === line.match.value,
    );
  return (
    line.icon ||
    configured?.icon ||
    line.img ||
    line.data?.img ||
    owned?.img ||
    systemCurrencyIcon(game.system.id, line) ||
    (line.unit === "currency" || line.kind === "actor"
      ? CURRENCY_ICON_FALLBACK
      : "icons/svg/item-bag.svg")
  );
}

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
    sourceUuid: row.line.match?.type === "source" && row.line.match.value,
    balance: balance ?? "—",
    maximum: Math.min(
      row.remaining,
      row.line.precision ? (balance ?? 0) : Math.floor(balance ?? 0),
    ),
    status,
    state: balance === null ? "unknown" : enough ? "enough" : "short",
    icon: lineIcon(row.line, actor),
  };
}

export function recipientBalances(invoice) {
  const progress = chargeProgress(invoice).filter((row) => row.remaining > 0);
  return chargeBalances(invoice.snapshot, progress);
}

export function chargeBalances({ actorId, recipientId }, progress) {
  const actor = game.actors.get(actorId);
  const owner = game.users.get(recipientId);
  const state = ownsActor(actor, owner) ? paymentState(actor) : null;
  const balances = paymentAvailability(
    state,
    progress.map(({ line, remaining }) => ({ ...line, amount: remaining })),
  );
  const charges = progress.map((row, index) => chargeRow(row, balances[index], actor));
  return {
    charges,
    affordable: Boolean(state) && charges.every((row) => row.state === "enough"),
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
  const { charges, affordable } = recipientBalances(invoice);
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
  return { charges, affordable };
}

export function recipientContext(invoice, preview = false) {
  const { snapshot } = invoice;
  const catalog = presentedCatalog(invoice, preview || !game.user.isGM);
  const user = game.users.get(snapshot.recipientId);
  const journal = game.journal.get(catalog?.place?.journalId);

  const { charges, affordable } = displayedCharges(invoice);
  const rewards = presentedRewards(invoice, preview || !game.user.isGM).map((line) =>
    line.sealed ? line : { ...line, icon: lineIcon(line) },
  );
  if (preview) addRollIndicators(snapshot, charges, rewards);
  return {
    catalog,
    charges,
    affordable,
    invoiceTitle: snapshot.title || catalog?.service?.name || translate("InvoiceCustom"),
    sourceLabel:
      (catalog || snapshot.title) && translate(catalog ? "InvoiceService" : "InvoiceCustomSource"),
    artwork: snapshot.image || catalog?.variant?.image || catalog?.service?.image,
    journalId: user && journal?.testUserPermission(user, "OBSERVER") && journal.id,
    inputRows: Object.entries(catalog?.inputs ?? {})
      .filter(([name]) => !Object.hasOwn(catalog.itemInputs ?? {}, name))
      .map(([name, input]) => ({
        name,
        value: input,
      })),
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
