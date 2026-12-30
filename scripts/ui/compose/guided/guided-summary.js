import { editedTerms } from "../../../domains/transactions/quotes/quote-edits-core.js";
import { previewColumns } from "../quotes/adjustment-preview.js";
import { actorPortrait } from "../recipients/card-recipients.js";
import { editorCurrencies } from "../../currencies/editor-currencies.js";
import { invoiceTerms } from "../composer.js";
import { observe, translate } from "../../../infrastructure/foundry/client-messages.js";
import { chosenPairs } from "../../shared/shared-composer.js";
import { renderDialogContent } from "../../templates/dom.js";

function recipientEntries(form) {
  return chosenPairs(form).map(({ actorId }) => {
    const actor = game.actors.get(actorId);

    return {
      label: actor?.visible ? actor.name : translate("Unavailable"),
      icon: actorPortrait(actor),
      link: actor?.visible && actor.uuid,
    };
  });
}

function entriesFor(rows) {
  return rows.map(({ icon, uuid, name, result: adjusted, amount, comparison }, index) => ({
    icon,
    comparison,
    link: uuid,
    label: translate("PriceLine", { amount: adjusted ?? amount, label: name }),
    overflow: index >= 2,
  }));
}

function customTerms(form) {
  const keys = new Map(editorCurrencies(true).map(({ id: currencyId, key }) => [currencyId, key]));
  const terms = editedTerms(invoiceTerms(form));

  for (const line of terms.price) if (keys.has(line.tender)) line.tender = keys.get(line.tender);
  for (const line of terms.rewards)
    if (keys.has(line.tenderId)) line.tenderId = keys.get(line.tenderId);

  return terms;
}

function summaryColumn(state, side, rows) {
  const pending =
    (state.errors.has("inputs") &&
      rows.some(({ source }) => source?.parameter || source?.expression || source?.itemInput)) ||
    state.form.querySelector(".invoices-transaction-terms").inert;
  const active = state.route.includes(side);
  const invalid = state.errors.has(side);
  const entries = pending || invalid || !active ? [] : entriesFor(rows);
  const heading = state.host.dataset.sharedMode
    ? side === "price"
      ? "Split.Pays"
      : "Split.Receives"
    : "Guided." + side;

  return {
    side,
    heading: translate(heading),
    entries,
    more: entries.length > 2 && translate("HistoryMoreTerms", { count: entries.length - 2 }),
    empty: translate(!active ? "None" : pending ? "Adjust.Pending" : "Guided.Unset"),
  };
}

export async function showSummary(state) {
  const { host, form, draft } = state;
  const sequence = ++state.summaryRevision;
  const recipients = recipientEntries(form);
  const terms = form.elements.serviceId ? draft.columns : await previewColumns(customTerms(form));

  if (sequence !== state.summaryRevision || state.form !== form) return;

  const columns = ["price", "rewards"].map((side, index) =>
    summaryColumn(state, side, terms?.[index]?.rows ?? []),
  );
  const overview = columns.filter(({ side }) => {
    if (draft.step === "inputs") return false;
    if (!["price", "rewards"].includes(draft.step)) return true;

    return side !== draft.step && state.route.includes(side);
  });
  const key = JSON.stringify([recipients, columns, overview.map(({ side }) => side)]);

  if (state.summaryKey === key && state.summaryForm === form) return;

  const body = await renderDialogContent("guided-summary", { recipients, columns, overview });

  if (sequence !== state.summaryRevision || state.form !== form) return;
  state.summaryKey = key;
  state.summaryForm = form;
  for (const template of body.querySelectorAll("template[data-comparison]")) {
    const panel = form.querySelector('[data-adjustment="' + template.dataset.comparison + '"]');

    panel?.querySelector("[data-guided-comparison]")?.replaceChildren(template.content);
    template.remove();
  }
  host.querySelector("[data-draft-summary]").replaceChildren(...body.children);
}

async function openDocument(link) {
  const uuid = link.dataset.historyLink;
  const doc = await foundry.utils.fromUuid(uuid).catch(() => null);

  if (link.dataset.historyLink !== uuid || !link.getClientRects().length) return;
  if (!link.isConnected || !doc?.visible) return ui.notifications.warn(translate("Unavailable"));

  const sheet = doc.sheet;

  if (!sheet) return;
  sheet.addEventListener?.("close", () => link.isConnected && link.focus(), { once: true });
  await sheet.render({ force: true });
}

export function bindSummary(host) {
  host.addEventListener("click", (event) => {
    if (
      !event.target.closest(
        "[data-draft-summary], [data-guided-comparison], [data-item-link], [data-input-source]",
      )
    )
      return;

    const more = event.target.closest("[data-summary-more]");
    const link = event.target.closest("[data-history-link]");

    if (link) {
      event.stopPropagation();

      return observe(openDocument(link));
    }
    if (!more) return;

    const expanded = more.getAttribute("aria-expanded") !== "true";

    more.setAttribute("aria-expanded", String(expanded));
    more.parentElement.toggleAttribute("data-expanded", expanded);
    more.textContent = expanded ? translate("Guided.Less") : more.dataset.summaryMore;
    more.focus();
  });
}
