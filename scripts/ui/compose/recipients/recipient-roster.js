import { translate } from "../../../infrastructure/foundry/client-messages.js";

function rosterChoices(card, copies) {
  return [...card.querySelectorAll(".invoices-recipient-choice")].map((row) => {
    const copy = row.cloneNode(true);

    copy.hidden = false;
    copy.removeAttribute("data-roster-overflow");

    const checkbox = copy.querySelector("input");

    checkbox.removeAttribute("data-recipient-pair");

    const original = row.querySelector("input");

    checkbox.checked = original.checked;
    copies.set(checkbox, original);

    return copy;
  });
}

function syncRoster(dialog, card, copies) {
  let selected = 0;

  for (const [copy, original] of copies) {
    copy.checked = original.checked;
    if (original.checked) selected++;
  }
  dialog.querySelector("[data-roster-summary]").textContent = translate("PlayerRosterSummary", {
    presence: card.querySelector("[data-recipient-presence]").textContent,
    selected,
    total: copies.size,
  });
}

function openRoster(dialog, card, copies) {
  copies.clear();

  const title = translate("PlayerRosterTitle", { player: card.dataset.recipientName });

  dialog.setAttribute("aria-label", title);
  dialog.querySelector("[data-roster-title]").textContent = title;
  dialog.style.setProperty("--recipient-color", card.style.getPropertyValue("--recipient-color"));
  dialog.querySelector("[data-roster-choices]").replaceChildren(...rosterChoices(card, copies));
  syncRoster(dialog, card, copies);
  dialog.showModal();

  const picker = dialog.closest("[data-recipient-picker]");
  const position = () => positionRoster(dialog, picker);

  position();

  const observer = new ResizeObserver(position);

  observer.observe(picker);
  observer.observe(dialog);
  dialog.addEventListener("close", () => observer.disconnect(), { once: true });
}

function positionRoster(dialog, picker) {
  if (!dialog.open) return;

  const bounds = picker.getBoundingClientRect();
  const center = (start, end, size, viewport) => {
    const middle = (Math.max(0, start) + Math.min(viewport, end)) / 2;

    return Math.max(16, Math.min(middle - size / 2, viewport - size - 16));
  };

  dialog.style.left =
    center(bounds.left, bounds.right, dialog.offsetWidth, window.innerWidth) + "px";
  dialog.style.top =
    center(bounds.top, bounds.bottom, dialog.offsetHeight, window.innerHeight) + "px";
}

function updateChoice(event, copies) {
  const original = copies.get(event.target);

  if (!original) return;
  event.stopPropagation();
  original.checked = event.target.checked;
  original.dispatchEvent(new Event("change", { bubbles: true }));
}

export function bindRecipientRoster(picker) {
  const dialog = picker.querySelector("[data-roster-dialog]");
  const copies = new Map();
  let trigger;
  const card = () => trigger.closest("[data-recipient-user]");

  picker.addEventListener("click", (event) => {
    const button = event.target.closest("[data-recipient-more]");

    if (!button) return;
    trigger = button;
    openRoster(dialog, card(), copies);
  });
  dialog.addEventListener("click", (event) => {
    if (event.target.closest("[data-roster-close], [data-recipient-sheet]")) dialog.close();
  });
  dialog.addEventListener("change", (event) => {
    updateChoice(event, copies);
    syncRoster(dialog, card(), copies);
  });
  picker.addEventListener("invoicesPresenceChanged", () => {
    if (dialog.open) queueMicrotask(() => dialog.open && syncRoster(dialog, card(), copies));
  });
  dialog.addEventListener("close", () => {
    dialog.querySelector("[data-roster-choices]").replaceChildren();
    copies.clear();
    trigger?.focus();
  });
}
