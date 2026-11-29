import { currencyTenders } from "../invoices/currency-setting.js";
import { eligibleRecipients } from "../invoices/foundry-invoices.js";
import { bindDescriptions, readDescription } from "./descriptions.js";
import { dialog, reportError, translate } from "./dialogs.js";
import { bindPriceLines, selectedPrices } from "./price-lines.js";
import { bindCustomPreview } from "./custom-preview.js";
import { bindRewards, selectedRewards } from "./reward-lines.js";
import { renderDialogContent } from "./templates/dom.js";

export function composeOptions() {
  const actors = [];
  const recipients = [];
  const tenders = Array.from(currencyTenders(), ([tenderId, tender]) => ({
    id: tenderId,
    label: tender.label,
  }));
  for (const actor of game.actors) {
    const owners = eligibleRecipients(actor);
    if (!owners.length) continue;
    actors.push({ id: actor.id, name: actor.name });
    recipients.push(...owners.map((user) => ({ actorId: actor.id, id: user.id, name: user.name })));
  }
  return { actors, recipients, tenders };
}

function bindRecipient(dialogElement) {
  const actor = dialogElement.querySelector('[name="actorId"]');
  const recipient = dialogElement.querySelector('[name="recipientId"]');
  const sync = () => {
    const options = Array.from(recipient.options).slice(1);
    const visible = options.filter((option) => option.dataset.actorId === actor.value);
    for (const option of options) {
      option.hidden = option.disabled = !visible.includes(option);
    }
    recipient.selectedIndex = visible.length === 1 ? visible[0].index : 0;
  };
  actor.addEventListener("change", sync);
  sync();
}

export function invoiceForm(form) {
  return {
    ...Object.fromEntries(new FormData(form)),
    ...readDescription(form),
    selections: selectedPrices(form),
    rewardSelections: selectedRewards(form),
  };
}

function sendInvoice(issue, sent, expected) {
  let sending = false;
  return async (form, application) => {
    if (sending) return;
    sending = true;
    try {
      const error = await issue(invoiceForm(form), expected?.());
      if (error) return ui.notifications.warn(translate(error));
      ui.notifications.info(translate("Sent"));
      await sent(application);
    } catch (error) {
      reportError(error);
    } finally {
      sending = false;
    }
  };
}

export function bindComposer(element) {
  bindDescriptions(element);
  bindRecipient(element);
  bindPriceLines(element);
  bindRewards(element);
}

export async function composerPanel(options, error) {
  const body = await renderDialogContent("compose-panel", {
    eligible: !error,
    empty: error && translate(error),
    seriesMode: options.seriesMode,
    batchMode: options.batchMode,
  });
  const form = body.querySelector("form");
  if (form) {
    const fields = await renderDialogContent("composer", options);
    form.querySelector("[data-compose-fields]").replaceChildren(fields);
  }
  return { body, form };
}

export function trackDraft(form) {
  for (const event of ["input", "change", "click"]) {
    form.addEventListener(event, (event) => {
      if (event.type !== "click" || event.target.closest("[data-price-add], [data-price-remove]"))
        form.dataset.draft = "true";
    });
  }
}

export async function mountComposer(target, { issue, preview }) {
  const options = composeOptions();
  const { body, form } = await composerPanel(options, !options.actors.length && "NoEligibleActors");
  if (form) {
    bindComposer(form);
    trackDraft(form);
    const expected = bindCustomPreview(form, preview, invoiceForm);
    const send = sendInvoice(issue, () => mountComposer(target, { issue, preview }), expected);
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      void send(form);
    });
  }
  target.replaceChildren(body);
}

export async function openComposer({ issue, preview }) {
  if (!game.user.isGM) return;
  const options = composeOptions();
  if (!options.actors.length) return ui.notifications.warn(translate("NoEligibleActors"));
  let expected;
  const send = sendInvoice(
    issue,
    (application) => application.close(),
    () => expected?.(),
  );
  const button = {
    action: "send",
    label: translate("Send"),
    default: true,
    callback: (event, button, application) => send(button.form, application),
  };
  return dialog("composer", translate("Compose"), options, [button], {
    classes: ["invoices-editor-dialog"],
    position: { top: 32, width: 560 },
    form: { closeOnSubmit: false },
    render: (event, application) => {
      bindComposer(application.element);
      expected = bindCustomPreview(application.element, preview, invoiceForm);
    },
  });
}
