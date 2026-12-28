import {
  sliderAmount,
  sliderPosition,
} from "../../domains/currencies/conversion/coin-pieces-core.js";
import { coinStep } from "../../core/denominations.js";
import {
  asCoins,
  mixedCoins,
  fromCoins,
} from "../../domains/currencies/conversion/exchange-terms-core.js";
import { tenderKey } from "../../domains/currencies/tenders/tender-core.js";
import { reportingLabel } from "../../infrastructure/foundry/reporting-currencies.js";
import { lineIcon } from "./line-icon.js";
import { translate } from "../../infrastructure/foundry/client-messages.js";

export function coinText(exchange, line, amount) {
  if (!Number.isFinite(amount)) return "—";

  return (
    asCoins(exchange, line, amount)
      .map((piece) => piece.amount + " " + piece.label)
      .join(" + ") || (amount ? "—" : "0")
  );
}

export function splitAmount(exchange, line, amount) {
  return line.quoted
    ? { amount: coinText(exchange, line, amount), unit: "" }
    : { amount, unit: line.label };
}

export function shortageMessage(actor, exchange, line, amount, balance) {
  return translate("Split.Shortage", {
    actor,
    ...splitAmount(exchange, line, amount),
    available: line.quoted ? coinText(exchange, line, balance) : balance,
  }).replace(/ {2,}/g, " ");
}

export function coinInputs(exchange, line, amount, actor) {
  if (!line.quoted) return;

  const coins = mixedCoins(exchange, line);

  if (coins.length < 2) return;

  const parts = asCoins(exchange, line, amount);

  return coins.map((coin, index) => ({
    index,
    label: reportingLabel(coin),
    icon: lineIcon(coin),
    step: coinStep(coin.precision),
    title: [actor, reportingLabel(coin)].filter(Boolean).join(" · "),
    value: parts.find((part) => tenderKey(part) === tenderKey(coin))?.amount ?? 0,
  }));
}

function mixedSlider(offer, describe) {
  const { slider } = offer;
  const max = sliderPosition(offer, slider.max);
  const middle = offer.pieceMinimums ? sliderAmount(offer, Math.floor(max / 2)) : slider.middle;

  return {
    ...slider,
    max,
    disabled: max === 0,
    value: sliderPosition(offer, slider.value),
    description: describe(slider.value),
    middleText: describe(middle),
    maxText: describe(sliderAmount(offer, max)),
  };
}

export function mixedOffer(offer, exchange, row) {
  const parts = coinInputs(exchange, offer, offer.value, row.actorName);

  if (!parts) return offer;

  const describe = (amount) => coinText(exchange, offer, amount);
  const hint = offer.reward
    ? translate("Split.Of", { amount: describe(offer.amount) })
    : translate("Shared.Available", { amount: describe(offer.balance) });

  return {
    ...offer,
    parts,
    hint,
    shortage:
      offer.short &&
      translate("InvoiceShort", {
        amount: describe(Number((offer.value - Number(offer.balance || 0)).toFixed(2))),
      }),
    slider: mixedSlider(offer, describe),
  };
}

export function readCoins(control, exchange, line) {
  const inputs = [...control.querySelectorAll("[data-coin-part]")];
  const values = inputs.map((field) => field.valueAsNumber);

  return fromCoins(exchange, line, values);
}

export function adjustFields(control, coin, input) {
  const fields = control.querySelectorAll("[data-coin-part]");
  const sliding = input.hasAttribute("data-share-slider");

  for (const field of fields) {
    field.setAttribute("aria-invalid", String(coin.short));
    if (sliding) field.value = coin.parts[Number(field.dataset.coinPart)].value;
  }
}
