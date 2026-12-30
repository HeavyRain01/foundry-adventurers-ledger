import { listboxCommand } from "../../input/native-controls.js";
import { combineAmounts } from "../../core/amount.js";
import { spendable } from "../../core/denominations.js";
import { exchangeAvailability } from "../../domains/currencies/conversion/exchange-core.js";
import {
  paymentSelection,
  roundedTip,
  tipBreakdown,
  tipTerms,
} from "../../domains/transactions/settlement/payment-tip-core.js";
import { canPay } from "../../domains/currencies/wallets/wallet-core.js";
import { translate } from "../../infrastructure/foundry/client-messages.js";
import { coinText, readCoins } from "../currencies/converted-amount.js";
import { CUSTOM_TIP, tipSummary } from "../currencies/payment-tip.js";

function reset(panel) {
  panel.querySelector("[data-tip-choice]").checked = true;
  panel.querySelector("[data-tip-custom]").hidden = true;
  for (const field of panel.querySelectorAll("[data-tip-amount]")) field.value = "0";
}

function focusAmount(custom) {
  const field = custom.querySelector("input");

  field.focus();
  field.select();
}

export function bindTip(root, update) {
  const panel = root.querySelector("[data-payment-tip]");
  const first = panel?.querySelector("[data-tip-choice]");

  if (!first) return;

  const custom = panel.querySelector("[data-tip-custom]");
  let previous = first;

  root.querySelector("[data-choose-payment]")?.addEventListener("click", () => {
    previous = first;
  });

  panel.addEventListener("input", ({ target }) => {
    if (target.matches("[data-tip-choice]")) {
      custom.hidden = target.value !== CUSTOM_TIP;
      if (custom.hidden) previous = target;
      if (target === first) reset(panel);
      if (!custom.hidden) focusAmount(custom);
    }
    update();
  });
  custom.addEventListener("keydown", (event) => {
    if (listboxCommand(event) !== "close") return;
    event.preventDefault();
    event.stopPropagation();
    reset(panel);
    previous.checked = true;
    previous.focus();
    update();
  });
}

function selectedAmount(panel, exchange, line, index) {
  const choice = panel.querySelector("[data-tip-choice]:checked").value;

  if (choice !== CUSTOM_TIP) return roundedTip(line, Number(choice));

  const row = panel.querySelectorAll("[data-tip-line]")[index];

  return row.querySelector("[data-coin-part]")
    ? readCoins(row, exchange, line)
    : row.querySelector("input").valueAsNumber;
}

export function selectedTip(root, invoice) {
  const panel = root.querySelector("[data-payment-tip]");

  if (!panel || panel.hidden || !panel.querySelector("[data-tip-choice]")) return;

  const { snapshot } = invoice;
  const lines = tipTerms(snapshot);
  const amounts = lines.map((line, index) => selectedAmount(panel, snapshot.exchange, line, index));

  if (!tipBreakdown(lines, amounts)) return null;

  return amounts.some(Boolean) ? { version: 1, amounts } : undefined;
}

function updateLimits(panel, exchange, breakdown, state) {
  const { price, totals } = breakdown;
  const balances = exchangeAvailability(state, price, exchange);
  const rows = panel.querySelectorAll("[data-tip-line]");
  const missing = [];

  for (const [index, line] of price.entries()) {
    const held = spendable(balances[index] ?? 0, line.precision);
    const limit = combineAmounts(held, line.amount, line.precision, true) ?? 0;
    const short = combineAmounts(totals[index].amount, held, line.precision, true);

    rows[index].querySelector("[data-tip-limit]").textContent = translate("Tip.Limit", {
      amount: coinText(exchange, line, limit),
    });
    if (short) missing.push(coinText(exchange, line, short));
  }

  return missing.length ? translate("Tip.Short", { amount: missing.join(" + ") }) : "";
}

function showTip(panel, summary, error) {
  const choice = panel.querySelector("[data-tip-choice]:checked").value;
  const hint = choice === CUSTOM_TIP ? "CustomAmount" : Number(choice) ? "Round" : "Optional";

  panel.toggleAttribute("data-tip-error", !!error);
  panel.querySelector("[data-tip-feedback]").textContent = error || translate("Tip." + hint);
  panel.querySelector("[data-tip-value]").textContent = summary?.tip ?? "—";
  panel.querySelector("[data-tip-total]").textContent = summary?.total ?? "—";
  for (const field of panel.querySelectorAll("[data-tip-amount]"))
    field.setAttribute("aria-invalid", String(!!error));
}

export function previewTip(root, invoice, state, choosing, affordable) {
  const panel = root.querySelector("[data-payment-tip]");

  if (!panel) return { affordable };
  panel.hidden = !!choosing;
  if (choosing) {
    reset(panel);

    return { affordable };
  }

  const { snapshot } = invoice;
  const price = tipTerms(snapshot);
  const tip = selectedTip(root, invoice);
  const breakdown = tip !== null && tipBreakdown(price, tip?.amounts ?? price.map(() => 0));
  const plan = paymentSelection(invoice, undefined, tip);
  const valid =
    tip === undefined
      ? affordable
      : !!(plan && state && canPay(state, plan.lines, snapshot.exchange));
  const short = breakdown && updateLimits(panel, snapshot.exchange, breakdown, state);
  const error = !plan
    ? translate("Tip.Invalid")
    : valid || !tip
      ? ""
      : short || translate("Conversion.NeedExact");

  showTip(panel, breakdown && tipSummary(snapshot.exchange, breakdown), error);

  return { affordable: valid, plan, error };
}
