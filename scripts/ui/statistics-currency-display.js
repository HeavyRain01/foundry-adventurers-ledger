import { dateFieldCommand } from "../input/native-controls.js";
import { observe } from "./dialogs.js";
import { saveCurrencyDisplay } from "./statistics-currency.js";

export function bindCurrencyDisplay(body, target, render) {
  const block = body.querySelector("[data-report-display]");
  const toggle = block.querySelector("[data-display-toggle]");
  const menu = block.querySelector("[data-display-menu]");
  const options = Array.from(menu.querySelectorAll("button"));
  function expand(open) {
    menu.hidden = !open;
    toggle.setAttribute("aria-expanded", String(open));
  }
  toggle.onclick = () => expand(menu.hidden);
  block.onfocusout = (event) => {
    if (!block.contains(event.relatedTarget)) expand(false);
  };
  block.onkeydown = (event) => navigateChoices(event, menu, toggle, options, expand);
  menu.onclick = (event) => {
    const choice = event.target.closest("[data-display-choice]");
    if (choice) observe(selectDisplay(choice.dataset.displayChoice, target, render));
  };
}

function navigateChoices(event, menu, toggle, options, expand) {
  const command = dateFieldCommand(event);
  if (command === "close" && !menu.hidden) {
    expand(false);
    toggle.focus();
  } else if (command === "next" || command === "previous") {
    expand(true);
    const index = options.indexOf(event.target);
    options[
      (index + (command === "next" ? 1 : index === -1 ? 0 : -1) + options.length) % options.length
    ]?.focus();
  } else return;
  event.preventDefault();
  event.stopPropagation();
}

async function selectDisplay(preference, target, render) {
  await saveCurrencyDisplay(preference);
  for (const other of document.querySelectorAll(".invoices-statistics")) {
    if (!target.contains(other))
      other.dispatchEvent(new Event("currencyrefresh", { bubbles: true }));
  }
  await render();
  target.querySelector("[data-display-toggle]")?.focus();
}
