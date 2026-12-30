import { eligibleRecipients } from "../../../infrastructure/persistence/foundry-invoices.js";
import { observe, translate } from "../../../infrastructure/foundry/client-messages.js";
import { composerError } from "../composer-validation.js";
import { bindRecipientFilter } from "./recipient-filter.js";
import { bindRecipientRoster } from "./recipient-roster.js";

const PREVIEW_SIZE = 2;

function roster(user, byName) {
  const hidden = user.actors.length - PREVIEW_SIZE;

  return {
    ...user,
    more:
      hidden > 0 &&
      translate(hidden === 1 ? "ShowOneMoreActor" : "ShowMoreActors", { count: hidden }),
    actors: user.actors
      .sort(byName)
      .map((actor, index) => ({ ...actor, overflow: index >= PREVIEW_SIZE })),
  };
}

export function recipientOptions() {
  const users = new Map();

  for (const actor of game.actors) {
    for (const user of eligibleRecipients(actor)) {
      if (!users.has(user.id)) {
        const color = user.color?.toString();

        users.set(user.id, {
          id: user.id,
          name: user.name,
          color: /^#[0-9a-f]{6}$/i.test(color) ? color : "#8492a0",
          actors: [],
        });
      }
      users.get(user.id).actors.push({ id: actor.id, name: actor.name, image: actor.img });
    }
  }

  const byName = (first, second) => first.name.localeCompare(second.name);
  const recipients = [...users.values()].sort(byName).map((user) => roster(user, byName));

  return { recipients };
}

function updateSelection(picker, selected, total) {
  total.textContent = translate("SelectionCount", {
    count: selected.size,
  });
  for (const group of picker.querySelectorAll("[data-recipient-user]")) {
    const count = group.querySelector("[data-recipient-count]");

    if (!count) continue;
    count.textContent = translate("RecipientFraction", {
      count: group.querySelectorAll("input:checked").length,
      total: group.querySelectorAll("input").length,
    });
  }
  picker.querySelector("[data-recipient-required]").hidden = true;
}

function bindSelection(picker) {
  const selected = new Set();
  const total = picker.querySelector("[data-recipient-total]");
  const actor = picker.querySelector('[name="actorId"]');
  const recipient = picker.querySelector('[name="recipientId"]');

  picker.addEventListener("change", (event) => {
    const choice = event.target;

    if (!choice.matches("[data-recipient-pair]")) return;
    event.stopPropagation();
    if (choice.checked) {
      selected.add(choice);
    } else selected.delete(choice);
    updateSelection(picker, selected, total);

    const [primary] = selected;
    const actorId = primary?.dataset.actorId ?? "";
    const recipientId = primary?.dataset.recipientId ?? "";

    if (actor.value === actorId && recipient.value === recipientId) return;
    actor.value = actorId;
    recipient.value = recipientId;
    actor.dispatchEvent(new Event("change", { bubbles: true }));
  });
  updateSelection(picker, selected, total);

  return () =>
    [...selected]
      .slice(1)
      .map(({ dataset: { actorId, recipientId } }) => ({ actorId, recipientId }));
}

function activateRecipient(event) {
  const link = event.target.closest("[data-recipient-sheet]");

  if (!link) {
    if (event.target.closest("input, button")) return;

    const row = event.target.closest(
      '[data-guided-step="recipients"] .invoices-recipient-card .invoices-recipient-choice',
    );

    row?.querySelector("[data-recipient-pair]")?.click();

    return;
  }
  event.preventDefault();
  event.stopPropagation();

  const actor = game.actors.get(link.dataset.recipientSheet);

  if (!actor?.visible) return;

  const sheet = actor.sheet;

  if (link.closest('[data-guided-step="recipients"] .invoices-recipient-card')) {
    sheet.addEventListener?.("close", () => link.isConnected && link.focus(), { once: true });
  }
  observe(sheet.render({ force: true }));
}

export function bindRecipientPicker(element) {
  const picker = element.querySelector("[data-recipient-picker]");
  const toolbar = picker.querySelector(".invoices-recipient-toolbar");
  const filter = bindRecipientFilter(picker, toolbar);

  picker.addEventListener("input", (event) => {
    event.stopPropagation();
  });
  toolbar.addEventListener("click", (event) => {
    const status = event.target.closest("[data-recipient-status]");

    if (status) {
      for (const button of toolbar.querySelectorAll("[data-recipient-status]"))
        button.setAttribute("aria-pressed", String(status === button));
      filter();
    }
  });
  picker.addEventListener("click", activateRecipient);
  bindRecipientRoster(picker);
  picker.addEventListener("invoicesPresenceChanged", filter);
  filter();

  return bindSelection(picker);
}

export function recipientReady(form) {
  if (form.elements.namedItem("actorId").value) return true;

  const picker = form.querySelector("[data-recipient-picker]");

  composerError(form, translate("RecipientRequired"), picker);
  form.closest("[data-transaction]").querySelector("[data-recipient-status]").focus();

  return false;
}
