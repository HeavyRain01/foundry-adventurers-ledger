import { observe, translate } from "../../infrastructure/foundry/client-messages.js";
import { renderDialogContent } from "../templates/dom.js";

function holdRow({ id: invoiceId, snapshot, rolls }) {
  return {
    id: invoiceId,
    title: snapshot.title || snapshot.catalog.service.name,
    actor: snapshot.actorName,
    inputs: snapshot.catalog.rollPlan.formulas.map(({ name, formula }) => ({
      name,
      formula,
      value: rolls[name],
      rolled: translate("RolledValue", { value: rolls[name] ?? translate("Unavailable") }),
    })),
  };
}

export async function showHeldInvoices(host, actions, active) {
  const slot = host?.querySelector("[data-held-invoices]");

  if (!slot || !game.user.isGM || !actions.listHeld) return;

  const records = await actions.listHeld();
  const body = await renderDialogContent("held-invoices", { records: records.map(holdRow) });

  if (!active() || !slot.isConnected || !game.user.isGM) return;
  slot.replaceChildren(body);
  for (const row of body.querySelectorAll("[data-held-id]")) {
    const panel = row.closest("[data-manager-panel]");

    if (panel?.dataset.heldTarget === row.dataset.heldId) {
      delete panel.dataset.heldTarget;
      row.querySelector("input")?.focus();
    }

    const button = row.querySelector("button");

    button.onclick = () => observe(correct(row, button, actions));
  }
}

async function correct(row, button, actions) {
  const values = [];

  for (const field of row.querySelectorAll("input")) {
    if (!field.reportValidity()) return;
    values.push([field.name, Number(field.value)]);
  }
  button.disabled = true;
  try {
    const outcome = await actions.correctHeld(row.dataset.heldId, Object.fromEntries(values));

    if (outcome.error || outcome.held)
      row.querySelector("[role=alert]").textContent = translate(outcome.error ?? "HeldRoll");
    else {
      const section = row.closest("section");

      row.remove();
      if (!section.querySelector("[data-held-id]")) section.remove();
    }
  } finally {
    button.disabled = false;
  }
}
