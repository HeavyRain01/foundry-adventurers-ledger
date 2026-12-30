const DESTINATION = "[data-pane-destination]";

function reveal(button) {
  const row = button.parentElement;
  const bounds = row.getBoundingClientRect();
  const item = button.getBoundingClientRect();

  if (item.left < bounds.left) row.scrollLeft += item.left - bounds.left;
  else if (item.right > bounds.right) row.scrollLeft += item.right - bounds.right;
}

export function revealPaneNavigation(control) {
  if (control.hidden) return;
  requestAnimationFrame(() => {
    const button = control.querySelector('[data-pane-destination][aria-current="true"]');

    if (!button || control.hidden) return;

    const focused = control.ownerDocument.activeElement;

    reveal(button.parentElement.contains(focused) ? focused : button);
  });
}

export function renderPaneNavigation(control, destination) {
  const buttons = control.querySelectorAll(DESTINATION);

  for (const button of buttons) {
    const current = button.value === destination;

    button.setAttribute("aria-current", String(current));
    button.tabIndex = current ? 0 : -1;
  }
  revealPaneNavigation(control);
}

export function bindPaneNavigation(control, choose) {
  const row = control.querySelector(".invoices-pane-navigation");

  row.addEventListener("click", (event) => {
    const button = event.target.closest(DESTINATION);

    if (button) choose(button.value);
  });
  row.addEventListener("focusout", (event) => {
    if (row.contains(event.relatedTarget)) return;

    const current = row.querySelector('[aria-current="true"]');

    if (current) renderPaneNavigation(control, current.value);
  });
  row.addEventListener("keydown", (event) => {
    const buttons = Array.from(row.querySelectorAll(DESTINATION));
    const index = buttons.indexOf(event.target);
    const positions = {
      ArrowLeft: (index - 1 + buttons.length) % buttons.length,
      ArrowRight: (index + 1) % buttons.length,
      Home: 0,
      End: buttons.length - 1,
    };

    if (index < 0 || !Object.hasOwn(positions, event.key)) return;
    event.preventDefault();

    const next = buttons[positions[event.key]];

    for (const button of buttons) button.tabIndex = button === next ? 0 : -1;
    next.focus({ preventScroll: true });
    reveal(next);
  });
}
