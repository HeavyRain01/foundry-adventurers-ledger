import { LISTBOX_COMMAND } from "../../input/navigation-core.js";
import { dateFieldCommand } from "../../input/native-controls.js";
import { observe } from "../../infrastructure/foundry/client-messages.js";

function displayRows(picker, searching) {
  const query = picker.input.value.trim().toLocaleLowerCase(game.i18n.lang);
  let matches = 0;

  picker.rows.forEach((row) => {
    const label = row.dataset.tenderName.toLocaleLowerCase(game.i18n.lang);

    row.hidden = searching ? !label.includes(query) : !row.hasAttribute("data-tender-top");
    if (!row.hidden) matches++;
  });
  picker.reset.hidden = searching;
  if (picker.other) picker.other.hidden = searching;
  picker.empty.hidden = Boolean(matches);
  picker.menu.hidden = false;
  picker.menu.classList.toggle("invoices-statistics-choices--search", searching);
  picker.toggle.setAttribute("aria-expanded", String(!searching));
}

function closePicker(picker) {
  picker.menu.hidden = true;
  picker.toggle.setAttribute("aria-expanded", "false");
}

function pickerKeys(event, picker) {
  const command = dateFieldCommand(event);

  if (command === LISTBOX_COMMAND.CLOSE && !picker.menu.hidden) {
    const searching = picker.menu.classList.contains("invoices-statistics-choices--search");

    closePicker(picker);
    (searching ? picker.input : picker.toggle).focus();
  } else if (
    command === LISTBOX_COMMAND.NEXT &&
    [picker.toggle, picker.input].includes(event.target)
  ) {
    displayRows(picker, event.target === picker.input);
    picker.menu.querySelector("div:not([hidden]) > [data-select-tender]")?.focus();
  } else if (
    command === LISTBOX_COMMAND.ACCEPT &&
    event.target === picker.input &&
    !picker.menu.hidden
  ) {
    picker.menu.querySelector("div:not([hidden]) > [data-select-tender]")?.click();
  } else return;
  event.preventDefault();
  event.stopPropagation();
}

function bindMenu(host, picker) {
  picker.toggle.addEventListener("click", () => {
    if (picker.toggle.getAttribute("aria-expanded") === "true") closePicker(picker);
    else displayRows(picker, false);
  });
  picker.input.addEventListener("click", () => displayRows(picker, true));
  picker.input.addEventListener("input", () => displayRows(picker, true));
  host.addEventListener("keydown", (event) => pickerKeys(event, picker));
  host.addEventListener("focusout", (event) => {
    if (!host.contains(event.relatedTarget) && !event.target.closest("[data-tender-reference]"))
      closePicker(picker);
  });
}

function bindOther(body, picker, state) {
  const more = body.querySelector("[data-tender-more]");

  if (!more) return;

  const expand = (expanded) => {
    state.expanded = expanded;
    more.setAttribute("aria-expanded", String(expanded));
    for (const row of body.querySelectorAll("[data-tender-extra]")) row.hidden = !expanded;
  };

  more.addEventListener("click", () => expand(!state.expanded));
  picker.other.querySelector("[data-open-other]").addEventListener("click", () => {
    closePicker(picker);
    expand(true);
    more.focus();
  });
}

export function bindTenderPicker(body, state, render) {
  const host = body.querySelector("[data-tender-picker]");

  if (!host) return;

  const picker = {
    input: host.querySelector("[data-tender-search]"),
    toggle: host.querySelector("[data-tender-toggle]"),
    menu: host.querySelector("[data-tender-menu]"),
    rows: host.querySelectorAll("[data-tender-row]"),
    reset: host.querySelector("[data-tender-reset]"),
    empty: host.querySelector("[data-tender-empty]"),
    other: host.querySelector("[data-tender-other]"),
  };

  bindMenu(host, picker);
  bindOther(body, picker, state);
  body.addEventListener("click", (event) => {
    const choice = event.target.closest("[data-select-tender]");

    if (!choice) return;
    state.tender = choice.dataset.selectTender;
    state.expanded = Boolean(choice.closest("[data-tender-extra]"));
    observe(
      render().then(
        (shown) => shown && state.target.querySelector("[data-tender-toggle]")?.focus(),
      ),
    );
  });
}
