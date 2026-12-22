import { MODULE_ID } from "../core/identity.js";
import { CURRENCY_ICON_FALLBACK } from "../invoices/currency-icons-core.js";
import { reportingSettings, displayFlag } from "../invoices/reporting-currencies.js";
import {
  convertMovements,
  formatQuantity,
  movementCurrency,
} from "../invoices/reporting-rates-core.js";
import { translate } from "./dialogs.js";
import { currencyFields } from "./currency-form.js";
import { currencyIcon } from "./currency-icon.js";

export function displayChoices(choices) {
  return [
    { key: "separate", label: translate("ReportingSeparate") },
    ...choices
      .filter((currency) => currency.rate && !currency.excluded)
      .map((currency) => ({
        key: currency.key,
        label: translate("ReportingConvert", { name: currency.label }),
      })),
  ];
}

async function displayIcons(choices, display) {
  const rated = choices.filter((currency) => currency.rate);
  const icons = new Map(
    await Promise.all(
      rated.map(async ({ key, definition }) => {
        const { kind, storage, icon } = currencyFields(definition);
        return [key, (await currencyIcon(kind, storage, icon)).path];
      }),
    ),
  );
  icons.set("separate", CURRENCY_ICON_FALLBACK);
  icons.set("world", icons.get(display) ?? CURRENCY_ICON_FALLBACK);
  return icons;
}

function reportOptions(choices, display) {
  const options = displayChoices(choices);
  const world =
    choices.find((currency) => currency.key === display)?.label ?? translate("ReportingSeparate");
  options.unshift({ key: "world", label: translate("ReportingWorldValue", { name: world }) });
  return options;
}

function displayControls(options, icons, selected) {
  return {
    displayFiltered: selected !== "world",
    currencyToggle: translate("ReportingToggle", {
      name: options.find((option) => option.key === selected).label,
    }),
    currencyOptions: options.map((option) => ({
      ...option,
      icon: icons.get(option.key),
      selected: option.key === selected,
    })),
  };
}

export async function currencyReport(rows, state) {
  const { choices, display } = reportingSettings();
  const options = reportOptions(choices, display);
  const preference = game.user.getFlag(MODULE_ID, displayFlag);
  const selected = options.some((option) => option.key === preference) ? preference : "world";
  const target = choices.find(
    (currency) => currency.key === (selected === "world" ? display : selected),
  );
  const wasConverted = state.converted && state.converted.tender === state.tender;
  const report = convertMovements(rows, choices, target, state.tender);
  if (wasConverted) {
    const original =
      !target &&
      rows.find((row) => movementCurrency(row.line, choices)?.key === state.converted.currency);
    report.selected = target ? report.targetKey : original?.tender;
  }
  state.converted = target && { tender: report.targetKey, currency: target.key };
  const icons = await displayIcons(choices, display);
  const precision = target ? (target.definition.precision ?? 0) : 2;
  return {
    ...report,
    choices,
    format: (amount, divisor = 1n) =>
      formatQuantity(amount, report.scale * divisor, game.i18n.lang, precision),
    controls: displayControls(options, icons, selected),
  };
}

export function saveCurrencyDisplay(preference) {
  return game.user.setFlag(MODULE_ID, displayFlag, preference);
}
