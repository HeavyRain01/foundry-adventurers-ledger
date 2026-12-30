import { translate } from "../../infrastructure/foundry/client-messages.js";
import { ask } from "./draft-prompt.js";

import { currentEditor, leavePanel } from "../workspace/editor-guard.js";

const composers = new WeakMap();

export function registerComposer(host, discard) {
  composers.set(host, discard);
}

const labels = {
  places: "ManagerPlaces",
  catalog: "ServiceListTitle",
  categories: "ManagerCategories",
  compose: "ManagerCompose",
  series: "SchedulesMenu",
  statistics: "ManagerStatistics",
};

function identify(panel) {
  const page = panel.dataset.managerPanel;
  const form = panel.querySelector("[data-draft]") ?? panel.querySelector("form");
  const inner = panel.querySelector(".invoices-variation-editor");
  const host = panel.querySelector("[data-transaction]");
  const discard = page === "compose" && composers.get(host);

  const title = form?.elements.namedItem("name")?.value || form?.elements.namedItem("title")?.value;
  const place = form?.elements.namedItem("attachmentId")?.selectedOptions?.[0]?.dataset.name;
  const child =
    inner?.querySelector('[name="variationName"]')?.value ||
    inner?.querySelector("[data-card-ancestor]:last-of-type")?.textContent ||
    inner?.querySelector("h2")?.textContent;
  const subject = [
    translate(labels[page]),
    title || panel.querySelector("h2")?.textContent,
    child,
    place,
  ]
    .filter(Boolean)
    .join(" / ");
  const kind = discard ? "Transaction" : "Editor";

  return { form, inner, discard, subject, kind };
}

export async function confirmQuoteChange(form) {
  const panel = form.closest('[data-manager-panel="compose"]');

  if (!panel) return false;

  const draft = identify(panel);
  const action = await ask(panel, draft);

  if (!panel.contains(form) || !form.isConnected) return false;
  if (action === "open") form.elements.title.focus();

  return action === "discard";
}

export async function resolveDraft(panel, reveal) {
  if (currentEditor(panel)) return leavePanel(panel);

  const draft = identify(panel);
  const action = await ask(panel, draft);

  if (!panel.isConnected || (draft.form && !panel.contains(draft.form))) return false;
  if (action === "discard" && draft.discard) {
    await draft.discard();

    return true;
  }
  if (action === "open") {
    reveal(panel.dataset.paneKey);

    const root = draft.inner ?? draft.form ?? panel;
    const field =
      root.querySelector(":invalid") ??
      root.querySelector(
        '[name="variationName"], [data-variation-mode], [name="name"], [name="title"]',
      ) ??
      root.querySelector("button:not(:disabled)");

    field?.focus();
  }

  return false;
}
