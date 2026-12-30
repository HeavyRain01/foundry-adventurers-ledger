import { amountInput } from "../../domains/catalog/catalog-terms-core.js";
import { inputOptions } from "../blocks/suggestions/input-suggestion-options.js";
import { SuggestionMenu } from "../blocks/suggestions/suggestion-menu.js";

export const amountField = "[data-currency-amount], [data-item-quantity][type=text]";

function eligible(input) {
  return inputOptions(input, input.value.slice(1)).filter(amountInput);
}

class CurrencySuggestions extends SuggestionMenu {
  update(input) {
    if (!input.matches(":focus") || !/^@[a-zA-Z0-9_]*$/.test(input.value)) return this.close();
    this.show(input, eligible(input), input.value);
  }

  accept(name) {
    const input = this.dom;

    if (!eligible(input).some((option) => option.name === name)) return this.close();
    input.value = "@" + name;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
    this.close();
  }

  position() {
    const field = this.dom.getBoundingClientRect();
    const bounds = this.dom.closest(".invoices-term-editor").getBoundingClientRect();

    this.menu.style.maxWidth = Math.min(innerWidth, bounds.width) + "px";

    const right = Math.min(innerWidth, bounds.right) - this.menu.offsetWidth;
    const left = Math.max(0, Math.min(field.left, right));
    const height = this.menu.offsetHeight;
    const top =
      field.bottom + height + 4 <= innerHeight ? field.bottom + 4 : field.top - height - 4;

    this.menu.style.left = left + "px";
    this.menu.style.top = Math.max(0, top) + "px";
  }
}

export function bindCurrencySuggestions(section, inputs) {
  const menu = section.querySelector("[data-input-suggestions]");

  if (!menu) return;

  const suggestions = new CurrencySuggestions(menu);
  const position = () => suggestions.position();

  menu.addEventListener("toggle", () => {
    const action = menu.matches(":popover-open") ? "addEventListener" : "removeEventListener";

    window[action]("scroll", position, true);
    window[action]("resize", position);
  });
  for (const input of inputs) {
    input.setAttribute("aria-autocomplete", "list");
    input.autocomplete = "off";
  }
  section.addEventListener("input", (event) => {
    if (!event.isComposing && event.target.matches(amountField)) suggestions.update(event.target);
  });
  section.addEventListener(
    "keydown",
    (event) => {
      if (event.target.matches(amountField)) suggestions.keydown(event);
    },
    true,
  );
  section.addEventListener("focusout", ({ target }) => {
    if (target.matches(amountField)) suggestions.close();
  });
}
