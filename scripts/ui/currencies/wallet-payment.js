import { lineIcon } from "./line-icon.js";
import { combineAmounts } from "../../core/amount.js";
import { paymentMix } from "../../domains/currencies/conversion/exchange-core.js";
import { coinBreakdown } from "../../domains/currencies/conversion/exchange-terms-core.js";
import { reportingLabel } from "../../infrastructure/foundry/reporting-currencies.js";
import {
  paymentIntent,
  allocatedPrice,
  walletSummary,
} from "../../domains/currencies/wallets/wallet-core.js";
import { actorWallet } from "../../infrastructure/foundry/foundry-payment.js";
import { tenderKey } from "../../domains/currencies/tenders/tender-core.js";
import { translate, observe } from "../../infrastructure/foundry/client-messages.js";
import { renderDialogContent } from "../templates/dom.js";

const money = (lines) =>
  lines
    .filter((currency) => currency.amount)
    .map((currency) => currency.amount + " " + currency.label)
    .join(" + ") || translate("None");
const label = (key) => translate("Conversion." + key);

export function tokens(lines) {
  return lines
    .filter((coin) => coin.amount)
    .map((coin) => ({
      icon: lineIcon(coin),
      text: coin.amount + " " + coin.label,
    }));
}

function outcome(mix, intent) {
  const amount = (lines, currency) =>
    lines.find((row) => tenderKey(row) === tenderKey(currency))?.amount ?? 0;
  const after = mix.before.map((coin) => {
    const debit = combineAmounts(coin.amount, amount(mix.paid, coin), 2, true);

    return { ...coin, amount: combineAmounts(debit, amount(mix.back, coin), 2) };
  });

  return {
    paid: money(mix.paid),
    debits: tokens(mix.paid),
    credits: tokens(mix.back),
    confirm: mix.back.length ? translate("Conversion.Pay", { amount: money(mix.paid) }) : "",
    change: money(mix.back),
    after: tokens(after),
    status: label(mix.back.length ? "WithChange" : "Exact"),
    intent: JSON.stringify(intent),
  };
}

function options(exchange, state, lines, mix) {
  const single = [];

  for (const coin of mix.before) {
    if (!coin.amount) continue;

    const only = tenderKey(coin);
    const one = paymentMix(exchange, lines, state, only);

    if (!one.status)
      single.push({
        ...outcome(walletSummary(state, lines, one), paymentIntent(one, only)),
        name: translate("Conversion.Only", { name: reportingLabel(coin) }),
      });
  }
  if (single.length === 1 && mix.paid.length === 1) return single;

  const best = outcome(walletSummary(state, lines, mix), paymentIntent(mix));

  return [{ ...best, name: label("Best") + " · " + best.paid }, ...single];
}

export function walletPayment(snapshot, lines, state, receipt, approved) {
  const { exchange } = snapshot;

  if (!exchange && !snapshot.currencyPolicy) return;

  const proposed = receipt ? undefined : paymentMix(exchange, lines, state, approved?.only);
  const mix = receipt ?? walletSummary(state, lines, proposed);

  if (!mix) return;

  const price = tokens(
    mix.terms.flatMap((line) =>
      line.quoted ? coinBreakdown(exchange, line, line.amount) : [line],
    ),
  );
  const before = tokens(mix.before);
  const base = { price, before, settled: !!receipt };

  if (approved && paymentIntent(proposed)?.amounts !== approved.amounts)
    return { ...base, error: label("WalletChanged") };
  if (mix.status)
    return { ...base, error: label(mix.status === "insufficient" ? "Short" : "ExactNeeded") };

  const choices = !proposed || approved ? [] : options(exchange, state, lines, proposed);

  return {
    ...base,
    ...outcome(mix),
    choices,
    ...(receipt && { status: translate("Shared.paid") }),
  };
}

export function partyWallets(record, actors, nav) {
  if (nav.step === "rewards" || !record.snapshot.lines.length) return [];

  const { snapshot } = record;

  return actors
    .filter((actor) => actor.own)
    .flatMap((actor) => {
      const plan = (record.plans ?? record.receipts)?.find(
        (planEntry) => planEntry.actorId === actor.actorId,
      );
      const pending = record.status === "pending";
      const receipt = record.status === "paid" ? plan?.receipt : undefined;

      if (!pending && !receipt) return [];

      const state = pending && actorWallet(actor.actorId);
      const approved = pending && actor.vote && (plan?.tender ?? record.tenders?.[actor.actorId]);
      const price = allocatedPrice(snapshot, actor);
      const wallet = walletPayment(snapshot, price, state, receipt, approved);

      return wallet ? [{ ...wallet, name: actor.actorName, actorId: actor.actorId }] : [];
    });
}

export function tenderIntents(root) {
  const intents = {};

  for (const panel of root.querySelectorAll("[data-wallet]")) {
    const encoded = panel.querySelector("[data-tender]")?.value;

    if (encoded) intents[panel.dataset.wallet] = JSON.parse(encoded);
  }

  return intents;
}

function selectMix(root, select) {
  const box = select.closest("[data-wallet]");
  const choice = select.selectedOptions[0];
  const template = box.querySelectorAll("template[data-wallet-option]")[select.selectedIndex];

  for (const key of ["paid", "change", "after"]) {
    const source = template.content.querySelector("[data-" + key + "]");

    box
      .querySelector("[data-wallet-" + key + "]")
      .replaceChildren(...source.cloneNode(true).childNodes);
  }
  box.querySelector("[data-wallet-status]").textContent = choice.dataset.status;
  updateConfirm(root, choice.dataset.confirm);
}

function updateConfirm(root, confirm) {
  const label = root.querySelector("[data-wallet-confirm]");

  if (label) label.textContent = confirm || translate("PayFullBalance");
}

export function bindWallet(root, view = {}) {
  const saved = (view.walletChoices ??= new Map());

  for (const select of root.querySelectorAll("select[data-tender]")) {
    const key = select.closest("[data-wallet]").dataset.wallet;
    const previous = saved.get(key);

    if (previous && [...select.options].some((option) => option.value === previous)) {
      select.value = previous;
      selectMix(root, select);
    }
  }
  root.addEventListener("change", (event) => {
    const select = event.target.closest("select[data-tender]");

    if (!select) return;
    saved.set(select.closest("[data-wallet]").dataset.wallet, select.value);
    selectMix(root, select);
  });
}

export function refreshWallet(root, wallet) {
  const holder = root.querySelector("[data-wallet-slot]");

  if (!holder) return;

  const key = JSON.stringify(wallet) ?? "";

  if (holder.dataset.current === key) return;
  holder.dataset.current = key;
  updateConfirm(root, wallet?.confirm);
  if (!wallet) return holder.replaceChildren();
  observe(
    renderDialogContent("wallet-payment", wallet).then((body) => {
      if (holder.dataset.current === key) holder.replaceChildren(...body.children);
    }),
  );
}
