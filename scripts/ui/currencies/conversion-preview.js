import { previewPortraits } from "../../infrastructure/foundry/foundry-currencies.js";
import { preventSearchSubmit } from "../../input/native-controls.js";
import { coinStep } from "../../core/denominations.js";
import { rateParts, rateText } from "../../domains/currencies/conversion/rates-core.js";
import { currencyVisible } from "../../infrastructure/foundry/currency-setting.js";
import {
  previewSplit,
  MAX_PREVIEW_ACTORS,
  MIN_PREVIEW_ACTORS,
  validPreviewCount,
} from "../../domains/transactions/shared/split/conversion-preview-core.js";
import { tokens } from "./wallet-payment.js";
import { renderDialogContent } from "../templates/dom.js";
import { observe, translate } from "../../infrastructure/foundry/client-messages.js";
import { lineIcon } from "./line-icon.js";

export function equation(currency, base) {
  const ratio = rateParts(currency.rate);
  const inverse = !!ratio && ratio[0] < ratio[1];
  const [left, right] = inverse ? [base, currency] : [currency, base];

  return {
    inverse,
    left: left.label,
    right: right.label,
    first: lineIcon(left.definition),
    last: lineIcon(right.definition),
    amount: inverse ? rateText(ratio.slice().reverse()) : currency.rate,
  };
}

export function readRate(input) {
  const text = input.value.trim();
  const parts = rateParts(text);

  return parts && input.hasAttribute("data-inverse") ? rateText(parts.reverse()) : text;
}

function shifts(root) {
  for (const button of root.querySelectorAll("[data-shift]"))
    button.onclick = () => {
      const input = button.parentElement.querySelector("input");
      const [pieces, denominator] = rateParts(input.value) ?? [0n, 1n];
      const quantity = pieces + BigInt(button.dataset.shift) * denominator;

      input.value = quantity > 0n ? rateText([quantity, denominator]) : "";
      input.dispatchEvent(new Event("input", { bubbles: true }));
    };
}

function shuffled(values) {
  for (let end = values.length - 1; end > 0; end--) {
    const other = Math.floor(Math.random() * (end + 1));

    [values[other], values[end]] = [values[end], values[other]];
  }

  return values;
}

function portraits() {
  const actors = shuffled(previewPortraits());
  const names = shuffled(
    "Ari Cora Elin Sam Bryn Ida Mae Lars Len Uma Pax Tess Dara Orin Gale Nell Kit Fenn Ivo Zara Bea Rin Mira Rook".split(
      " ",
    ),
  );
  const icons = shuffled(
    "angel cowled mystery-man statue eye skull holy-shield aura oak pawprint".split(" "),
  );

  for (const name of names) {
    if (actors.length >= MAX_PREVIEW_ACTORS) break;
    if (!actors.some((actor) => actor.name === name))
      actors.push({ name, image: "icons/svg/" + icons[actors.length % icons.length] + ".svg" });
  }

  return actors.slice(0, MAX_PREVIEW_ACTORS);
}

export function previewDraft(config) {
  return {
    actors: portraits(),
    count: String(MIN_PREVIEW_ACTORS),
    simulate: false,
    wallets: [],
    price: config.choices.map((coin) => (coin.key === config.reference ? "5" : "")),
    coins: config.choices.map(({ definition, label }) => ({
      step: coinStep(definition.precision),
      label,
      visible: currencyVisible(definition),
      icon: lineIcon({ ...definition, unit: "currency" }),
    })),
  };
}

function fields(draft, amounts, owner) {
  return draft.coins.map((coin, index) => ({ ...coin, owner, value: amounts?.[index] ?? "" }));
}

export function previewFields(draft) {
  return {
    count: draft.count,
    simulate: draft.simulate,
    price: fields(draft, draft.price, translate("CatalogPrice")),
  };
}

function receipt(actor) {
  const { share, status, paid, back, after } = actor;
  const label = status
    ? "ExactNeeded"
    : !share.length
      ? "NoShare"
      : back?.length
        ? "WithChange"
        : "Exact";

  return {
    share: tokens(share),
    status: translate("Conversion." + label),
    error: !!status,
    paid: tokens(paid ?? []),
    back: tokens(back ?? []),
    after: tokens(after ?? []),
  };
}

function calculate(config, draft) {
  const count = Number(draft.count);
  const wallets = draft.simulate
    ? draft.wallets.slice(0, count).map((coins) => coins.map(Number))
    : undefined;
  const choices = config.choices.map((choice, index) => ({
    ...choice,
    visible: draft.coins[index].visible,
    definition: { ...choice.definition, icon: draft.coins[index].icon },
  }));

  return previewSplit({ ...config, choices }, draft.price.map(Number), count, wallets);
}

function values(scope) {
  return [...scope.querySelectorAll("[data-preview-coin]")].map((input) => {
    input.setAttribute("aria-invalid", String(!input.validity.valid));

    return input.value;
  });
}

async function renderActors(output, draft, count) {
  const actors = draft.actors.slice(0, count).map((actor, index) => ({
    ...actor,
    fields: fields(draft, draft.wallets[index], actor.name),
  }));
  const body = await renderDialogContent("conversion-shares", { actors });

  if (count === Number(draft.count)) output.replaceChildren(...body.children);
}

function readWallets(rows, draft) {
  for (const [index, row] of rows.entries()) {
    const wallet = row.querySelector("[data-simulated-wallet]");

    wallet.hidden = !draft.simulate;
    wallet.disabled = !draft.simulate;
    draft.wallets[index] = values(wallet);
  }
}

async function updatePreview(panel, config, draft, current) {
  const output = panel.querySelector("[data-split-preview]");
  const count = Number(draft.count);
  const valid = validPreviewCount(count);

  if (valid && output.childElementCount !== count) await renderActors(output, draft, count);
  if (!current()) return;

  const rows = [...output.children];

  readWallets(rows, draft);

  const invalid =
    panel.querySelector("input:invalid") ||
    panel.closest("form").querySelector("[data-rate][aria-invalid=true]");
  const split = valid && !invalid && calculate(config, draft);

  panel.querySelector("[data-preview-error]").hidden = !!split;

  const unpaid = panel.querySelector("[data-unpaid]");

  unpaid.hidden = !split?.unpaid?.length;
  if (!split) {
    for (const row of rows) row.querySelector("[data-preview-result]").replaceChildren();

    return;
  }

  const body = await renderDialogContent("conversion-result", {
    actors: split.actors.map(receipt),
    simulate: draft.simulate,
    unpaid: tokens(split.unpaid),
  });

  if (!current()) return;
  unpaid.replaceChildren(body.firstElementChild);
  for (const row of rows)
    row.querySelector("[data-preview-result]").replaceChildren(body.firstElementChild);
}

export function bindPreview(root, config, draft) {
  const form = root.querySelector("form");
  const panel = form.querySelector("[data-preview-panel]");
  const { conversions, allowChange, previewCount, simulate } = form.elements;
  let generation = 0;
  const refresh = () => {
    config.conversions = conversions.checked;
    config.allowChange = allowChange.checked;
    allowChange.disabled = !conversions.checked;
    draft.price = values(panel.querySelector("[data-preview-price]"));
    draft.simulate = simulate.checked;
    draft.count = previewCount.value;

    const pending = ++generation;

    observe(updatePreview(panel, config, draft, () => pending === generation));
  };

  form.addEventListener("input", () => queueMicrotask(refresh));
  preventSearchSubmit(panel);
  shifts(root);
  refresh();
}
