import { CURRENCY_DISPLAY } from "../../domains/reporting/report-options-core.js";
import { CURRENCY_ICON_FALLBACK } from "../../domains/currencies/tenders/currency-icons-core.js";
import { formatQuantity } from "../../domains/currencies/conversion/reporting-rates-core.js";
import { translate } from "../../infrastructure/foundry/client-messages.js";
import { currencyFields } from "../../domains/currencies/tenders/definitions-core.js";
import { currencyIcon } from "../currencies/currency-icon.js";

export function displayChoices(choices) {
  return [
    { key: CURRENCY_DISPLAY.SEPARATE, label: translate("ReportingSeparate") },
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

  icons.set(CURRENCY_DISPLAY.SEPARATE, CURRENCY_ICON_FALLBACK);
  icons.set(CURRENCY_DISPLAY.WORLD, icons.get(display) ?? CURRENCY_ICON_FALLBACK);

  return icons;
}

function reportOptions(choices, display) {
  const options = displayChoices(choices);
  const world =
    choices.find((currency) => currency.key === display)?.label ?? translate("ReportingSeparate");

  options.unshift({
    key: CURRENCY_DISPLAY.WORLD,
    label: translate("ReportingWorldValue", { name: world }),
  });

  return options;
}

function displayControls(options, icons, selected) {
  return {
    displayFiltered: selected !== CURRENCY_DISPLAY.WORLD,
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

export async function currencyReport({ choices, display, selected, precision, scale }) {
  const options = reportOptions(choices, display);
  const icons = await displayIcons(choices, display);

  return {
    choices,
    format: (amount, divisor = 1n) =>
      formatQuantity(amount, scale * divisor, game.i18n.lang, precision),
    controls: displayControls(options, icons, selected),
  };
}
