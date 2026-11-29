import { filterInvoices, summarizeInvoices } from "../invoices/history-core.js";
import { canRemind } from "../invoices/status-history-core.js";
import { dialog, observe, translate } from "./dialogs.js";
import { displayInvoice, STATUS_KEYS, statusText } from "./invoice-windows.js";
import { displayStatusHistory, openReminderForm } from "./status-history.js";
import { renderDialogContent } from "./templates/dom.js";

function filterOptions(invoices, idKey, nameKey, collection) {
  const entries = new Map();
  for (const { snapshot } of invoices) {
    const documentId = snapshot[idKey];
    if (!entries.has(documentId))
      entries.set(documentId, collection.get(documentId)?.name ?? snapshot[nameKey]);
  }
  const frequencies = new Map();
  for (const label of entries.values()) frequencies.set(label, (frequencies.get(label) ?? 0) + 1);
  return [...entries]
    .sort((first, second) => first[1].localeCompare(second[1]))
    .map(([documentId, name]) => ({
      id: documentId,
      name:
        frequencies.get(name) > 1
          ? translate("CatalogIdentifiedName", { name, id: documentId.slice(-4) })
          : name,
    }));
}

function historyContext(invoices) {
  return {
    isGM: game.user.isGM,
    actors: filterOptions(invoices, "actorId", "actorName", game.actors),
    recipients: game.user.isGM
      ? filterOptions(invoices, "recipientId", "recipientName", game.users)
      : [],
    statuses: Object.keys(STATUS_KEYS).map((status) => ({ id: status, name: statusText(status) })),
  };
}

function historyGroups(invoices, canRespond) {
  const groups = new Map();
  for (const invoice of invoices) {
    const series = invoice.snapshot.series;
    const groupId = series?.id ?? "";
    if (!groups.has(groupId)) groups.set(groupId, { name: series?.name, rows: [] });
    groups.get(groupId).rows.push({
      ...displayInvoice(invoice, canRespond),
      events: displayStatusHistory(invoice),
      canRemind: game.user.isGM && canRemind(invoice),
    });
  }
  return [...groups.values()];
}

function bindHistory(element, invoices, canRespond, actions) {
  const filters = element.querySelector("[data-history-filters]");
  const results = element.querySelector("[data-history-results]");
  let revision = 0;
  async function refresh() {
    const attempt = ++revision;
    const fields = Object.fromEntries(
      Array.from(filters.querySelectorAll("select"), (select) => [select.name, select.value]),
    );
    const groups = historyGroups(filterInvoices(invoices, fields), canRespond);
    const content = await renderDialogContent("history-rows", {
      groups,
      filtered: Object.values(fields).some(Boolean),
    });
    if (attempt === revision) results.replaceChildren(content);
  }
  filters.addEventListener("change", () => observe(refresh()));
  bindHistoryActions(results, invoices, actions, refresh);
}

function bindHistoryActions(results, invoices, { reopen, sendReminder }, refresh) {
  results.addEventListener("click", (event) => {
    const button = event.target.closest("[data-invoice-review]");
    if (button) observe(reopen(button.dataset.invoiceReview));
    const remind = event.target.closest("[data-invoice-remind]");
    if (!remind || !sendReminder) return;
    const index = invoices.findIndex((invoice) => invoice.id === remind.dataset.invoiceRemind);
    observe(
      openReminderForm(invoices[index], sendReminder, (next) => {
        invoices[index] = next;
        return refresh();
      }),
    );
  });
}

async function fillHistory(element, invoices, canRespond, actions) {
  const groups = historyGroups(invoices, canRespond);
  const content = await renderDialogContent("history-rows", { groups });
  element.querySelector("[data-history-results]").replaceChildren(content);
  bindHistory(element, [...invoices], canRespond, actions);
}

export async function mountHistory(target, invoices, canRespond, actions) {
  const body = await renderDialogContent("history", historyContext(invoices));
  await fillHistory(body, invoices, canRespond, actions);
  target.replaceChildren(body);
}

export function openHistory(invoices, canRespond, actions) {
  return dialog(
    "history",
    translate(game.user.isGM ? "History" : "MyHistory"),
    historyContext(invoices),
    [{ action: "done", label: translate("Close") }],
    {
      classes: ["invoices-dialog"],
      position: { width: 640 },
      render: (event, application) =>
        observe(
          fillHistory(application.element, invoices, canRespond, actions).then(() => {
            if (application.rendered) application.setPosition({ height: "auto" });
          }),
        ),
    },
  );
}

function rewardStatistics(rewards, format) {
  const headings = {
    currency: "GrantedCurrencies",
    item: "GrantedItems",
    effect: "GrantedEffects",
  };
  return Object.entries(headings).flatMap(([group, heading]) => {
    const entries = rewards
      .filter((row) => row.group === group)
      .map((row) => ({ ...row, quantity: format.format(row.quantity) }));
    return entries.length ? [{ heading: translate(heading), entries }] : [];
  });
}

function categoryChart(groups, format) {
  return groups.map(({ label, selector, rows }) => {
    const ordered = [...rows.values()].sort((first, second) =>
      first.quantity < second.quantity ? 1 : -Number(first.quantity > second.quantity),
    );
    const maximum = ordered[0].quantity;
    return {
      label,
      selector,
      rows: ordered.map(({ name, quantity }) => ({
        name: name ?? translate("Uncategorized"),
        quantity: format.format(quantity),
        width: Number((quantity * 1000n) / maximum) / 10,
      })),
    };
  });
}

export function openStatistics(invoices) {
  return dialog(
    "statistics",
    translate(game.user.isGM ? "ManagerStatistics" : "MyStatistics"),
    statisticsContext(invoices),
    [{ action: "done", label: translate("Close") }],
    { classes: ["invoices-dialog", "invoices-personal-statistics"], position: { width: 640 } },
  );
}

export function statisticsContext(invoices) {
  const { issued, counts, totals, rewards, categories } = summarizeInvoices(invoices);
  const format = new Intl.NumberFormat(game.i18n.lang);
  const outcome = (status) => ({
    label: statusText(status),
    number: format.format(counts.get(status) ?? 0),
  });
  const rows = totals.map(({ quantity, ...entry }) => ({
    ...entry,
    quantity: format.format(quantity),
  }));
  return {
    issued,
    chart: categoryChart(categories, format),
    summary: [
      { label: translate("Issued"), number: format.format(issued) },
      outcome("paid"),
      outcome("denied"),
    ],
    other: [...counts.keys()]
      .filter((status) => status !== "paid" && status !== "denied")
      .map(outcome),
    currencies: rows.filter((row) => row.currency),
    items: rows.filter((row) => !row.currency),
    rewards: rewardStatistics(rewards, format),
  };
}
