import { closeDialogOnEscape } from "../input/native-controls.js";
import { reportingSettings } from "../invoices/reporting-currencies.js";
import { editorCurrencies } from "./catalog-editor-context.js";
import { renderDialogContent } from "./templates/dom.js";
import { observe, translate } from "./dialogs.js";

const label = (key, values) => translate("Conversion." + key, values);
const picker = "[data-coin-picker]";
const stored = '[name="extraCurrencyKeys"]';
const field = (root) => root?.querySelector(stored);
export function localExtras(root) {
  const values = JSON.parse(field(root)?.value ?? "[]");
  return values.length ? { extraCurrencies: values } : {};
}

function rows(root, selected) {
  const used = new Set(
    [...root.querySelectorAll("[data-coin-key]")]
      .filter((input) => input.value || input.dataset.quoteParameter)
      .map((input) => input.dataset.coinKey),
  );
  const inherited = JSON.parse(root.dataset.inheritedCoins ?? "[]");
  return editorCurrencies().map((row) => {
    const locked = used.has(row.key) || inherited.includes(row.key);
    return { ...row, locked, chosen: row.visible || locked || selected.includes(row.key) };
  });
}

function sync(root, button) {
  const selected = localExtras(root).extraCurrencies ?? [];
  const currencies = rows(root, selected);
  const visible = new Set(
    currencies.filter((currency) => currency.chosen).map((currency) => currency.key),
  );
  for (const input of root.querySelectorAll("[data-coin-key]")) {
    const tile = input.closest(".invoices-currency-amount");
    tile.hidden = !!input.dataset.coinKey && !visible.has(input.dataset.coinKey);
  }
  if (!button) return visible.size;
  button.closest(picker).hidden = currencies.every((currency) => currency.visible);
  button.querySelector("span").textContent = label("Count", { count: visible.size });
  button.classList.toggle("invoices-currency-picker__active", selected.length > 0);
}

async function popup(button, template, context, setup) {
  if (!game.user.isGM) return;
  const wrapper = await renderDialogContent(template, context);
  if (!button.isConnected) return;
  const dialog = wrapper.firstElementChild;
  button.closest(".application")?.append(dialog);
  if (!dialog.isConnected) button.after(dialog);
  dialog.addEventListener(
    "close",
    () => {
      dialog.remove();
      button.focus();
    },
    { once: true },
  );
  closeDialogOnEscape(dialog);
  dialog.querySelector("[data-cancel]").onclick = () => dialog.close();
  setup(dialog);
  dialog.showModal();
}

function choices(root) {
  const selected = localExtras(root).extraCurrencies ?? [];
  const currencies = rows(root, selected);
  const defaults = currencies
    .filter((currency) => currency.visible)
    .map((currency) => currency.currencyName)
    .join(", ");
  const options = currencies
    .filter((currency) => !currency.visible)
    .sort((left, right) => left.currencyName.localeCompare(right.currencyName));
  return { defaults, options, locked: options.some((coin) => coin.locked) };
}

function applyChoices(root, dialog) {
  const selected = localExtras(root).extraCurrencies ?? [];
  const keys = [...dialog.querySelectorAll("[data-extra-currency]:checked")]
    .filter((input) => !input.disabled || selected.includes(input.value))
    .map((input) => input.value);
  field(root).value = JSON.stringify(keys);
}

function openCoins(root, button, title) {
  const context = { title: label(title), ...choices(root) };
  return popup(button, "currency-choices", context, (dialog) => {
    dialog.querySelector("[data-apply]").onclick = () => {
      applyChoices(root, dialog);
      sync(root, button);
      changed(root);
      dialog.close();
    };
  });
}
function changed(root) {
  const target = field(root) ?? root;
  for (const type of ["input", "change"]) target.dispatchEvent(new Event(type, { bubbles: true }));
}

export function bindPicker(root, terms = {}, inherited = [], title = "Service") {
  const button = root?.querySelector("[data-pick-coins]");
  if (!button) return;
  root.dataset.inheritedCoins = JSON.stringify(inherited);
  field(root).value = JSON.stringify(terms.extraCurrencies ?? []);
  button.onclick = () => observe(openCoins(root, button, title));
  button.refreshVisibility = () => sync(root, button);
  sync(root, button);
}

function policyLabel(modeKey, settings) {
  if (modeKey === "auto") return label(settings.conversions ? "DefaultOn" : "DefaultOff");
  return label(modeKey === "on" ? "Enabled" : "Off");
}

function openPolicy(root, button, settings, update) {
  const { conversions, allowChange } = quoteOptions(root);
  const modes = ["auto", "on", "off"].map((modeKey) => ({
    value: modeKey,
    label: policyLabel(modeKey, settings),
    active: modeKey === conversions,
  }));
  const context = { ...choices(root), modes, group: crypto.randomUUID(), allowChange };
  return popup(button, "quote-conversion-menu", context, (dialog) => {
    const check = dialog.querySelector("[data-allow-change]");
    const mode = () => dialog.querySelector("input[type=radio]:checked").value;
    const syncChange = () => {
      check.disabled = mode() === "off" || (mode() === "auto" && !settings.conversions);
      dialog.querySelector("[data-change-hint]").textContent = label(
        check.disabled ? "ChangeDisabled" : "ChangeHint",
      );
    };
    dialog.onchange = syncChange;
    syncChange();
    dialog.querySelector("[data-apply]").onclick = () => {
      applyChoices(root, dialog);
      root.dataset.conversions = mode();
      root.dataset.allowChange = String(check.checked);
      if (allowChange !== check.checked) root.dataset.changeOverride = "true";
      update();
      changed(root);
      dialog.close();
    };
  });
}

export function quoteOptions(form) {
  const keys = JSON.parse(form.dataset.inheritedCoins ?? "[]");
  const extraCurrencies = [...new Set([...keys, ...(localExtras(form).extraCurrencies ?? [])])];
  return {
    extraCurrencies,
    conversions: form.dataset.conversions ?? "auto",
    allowChange: form.dataset.allowChange !== "false",
  };
}

export function bindQuotePolicy(host, form) {
  const button = host.querySelector("[data-quote-policy]");
  if (!button || !form) return;
  const update = () => {
    const settings = reportingSettings();
    if (!form.hasAttribute("data-change-override"))
      form.dataset.allowChange = String(settings.allowChange);
    const { conversions, allowChange } = quoteOptions(form);
    const count = sync(form);
    const policy = summaryPolicy(conversions, settings, allowChange);
    button.textContent = label(count === 1 ? "SingleSummary" : "Summary", { count, policy });
    button.classList.toggle(
      "invoices-quote-conversion__active",
      conversions !== "auto" ||
        !!localExtras(form).extraCurrencies ||
        allowChange !== settings.allowChange,
    );
  };
  button.onclick = () => observe(openPolicy(form, button, reportingSettings(), update));
  form.refreshCoins = update;
  button.refreshVisibility = () => refreshColumns(form, update);
  update();
}

function refreshColumns(form, update) {
  update();
  const columns = form.querySelector("[data-currency-columns]");
  if (!columns || !form.closest('[data-manager-panel="compose"]')) return;
  const available = new Set(
    [...columns.querySelectorAll("[data-coin-key]")].map((input) => input.dataset.coinKey),
  );
  if (editorCurrencies().some((coin) => !available.has(coin.key)))
    form.dispatchEvent(new Event("invoicesRefresh", { bubbles: true }));
}

function summaryPolicy(mode, settings, change) {
  if (mode === "off") return label("OriginalOnly");
  if (mode === "auto" && !settings.conversions) return label("AutoOff");
  if (!change) return label("ExactSummary");
  return label(mode === "auto" ? "AutoOn" : "ChangeAllowed");
}

export function refreshCurrencyPickers(scope = document) {
  for (const button of scope.querySelectorAll("[data-pick-coins], [data-quote-policy]"))
    button.refreshVisibility?.();
}

export function startQuote(form, initial) {
  form.toggleAttribute(
    "data-change-override",
    initial?.changeOverride ?? initial?.allowChange != null,
  );
  form.dataset.conversions = initial?.conversions ?? "auto";
  form.dataset.allowChange = String(initial?.allowChange ?? reportingSettings().allowChange);
  field(form).value = JSON.stringify(initial?.extraCurrencies ?? []);
  sync(form);
}
