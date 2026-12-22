import { combineAmounts } from "../core/amount.js";
import { listboxCommand } from "../input/native-controls.js";
import { observe, translate } from "./dialogs.js";
import { quantityText } from "./quote-display.js";

export function setPaymentActions(root, { busy, affordable, canContribute, choosing }) {
  const full = root.querySelector('[data-action="accept"]');
  full.disabled = busy || !affordable;
  full.hidden = !!choosing;
  full.querySelector("i").className = affordable ? "fa-solid fa-coins" : "fa-solid fa-lock";
  root.querySelector('[data-action="deny"]').disabled = busy;
  const submit = root.querySelector('[data-action="contribute"]');
  if (!submit) return;
  submit.hidden = !choosing;
  submit.disabled = busy || !canContribute;
  const choose = root.querySelector("[data-choose-payment]");
  const cancel = root.querySelector("[data-cancel-payment]");
  choose.disabled = cancel.disabled = busy;
  choose.hidden = choosing;
  choose.setAttribute("aria-expanded", String(choosing));
  cancel.hidden = !choosing;
}

export function paymentSummary(root, charges, planned) {
  const remaining = charges
    .map(({ line, index, remaining }) => ({
      ...line,
      amount: combineAmounts(remaining, planned.amounts[index], line.precision, true),
    }))
    .filter((line) => line.amount > 0);
  root.querySelector("[data-payment-feedback]").textContent = translate("PaymentSummary", {
    payment: quantityText(planned.lines),
    remaining: quantityText(remaining) || translate("None"),
  });
}

export function bindPaymentActions(app, submit, update) {
  const root = app.element;
  for (const button of root.querySelectorAll(".invoices-invoice-action[data-action]"))
    button.addEventListener("click", () => observe(submit(button.dataset.action, app)));
  const picker = root.querySelector("[data-contribution-picker]");
  if (!picker) return;
  const choose = root.querySelector("[data-choose-payment]");
  const cancel = root.querySelector("[data-cancel-payment]");
  choose.onclick = () => {
    picker.hidden = false;
    picker.append(root.querySelector("[data-payment-feedback]"));
    update();
    const field = picker.querySelector("input");
    field?.focus();
    field?.select();
  };
  cancel.onclick = () => {
    picker.hidden = true;
    picker.after(root.querySelector("[data-payment-feedback]"));
    for (const input of picker.querySelectorAll("input")) input.value = input.defaultValue;
    update();
    choose.focus();
  };
  picker.onkeydown = (event) => {
    if (listboxCommand(event) !== "close") return;
    event.preventDefault();
    event.stopPropagation();
    cancel.click();
  };
}
