import { MODULE_ID } from "../core/identity.js";
import { groupQuotes, pairKey } from "../invoices/issuance-core.js";
import { INVOICE_FLAG } from "../journals/journal-records-core.js";
import { dialog, observe, reportError, translate } from "./dialogs.js";
import { statusText } from "./invoice-windows.js";
import { bindPairFilters } from "./pair-filters.js";
import { renderDialogContent } from "./templates/dom.js";

function trackingRows(batch, invoices) {
  const statuses = new Map(
    invoices
      .filter((invoice) => invoice.snapshot.batch?.id === batch.id)
      .map(({ snapshot, status }) => [snapshot.batch.occurrence, status]),
  );
  return groupQuotes(batch).map((quote) => {
    const status = statuses.get(pairKey(quote));
    return { ...quote, status: status ? statusText(status) : translate("Unsent") };
  });
}

export function batchNotice(delivery) {
  if (delivery.error) ui.notifications.warn(translate(delivery.error));
  else if (delivery.remaining)
    ui.notifications.warn(translate("BatchIncomplete", { count: delivery.remaining }));
  else ui.notifications.info(translate("BatchSent"));
}

async function startTracking(application, subscribe, batch, list, filters) {
  const body = application.element.querySelector("[data-batch-tracking]");
  const target = body.querySelector("[data-batch-rows]");
  const apply = await bindPairFilters(body, groupQuotes(batch));
  if (!body.isConnected) return;
  let revision = 0;
  const refresh = async () => {
    const request = ++revision;
    const rows = trackingRows(batch, await list());
    const content = await renderDialogContent("batch-rows", { rows });
    if (request !== revision || !body.isConnected) return;
    target.replaceChildren(content);
    apply();
  };
  filters.refresh = refresh;
  for (const name of ["createJournalEntry", "updateJournalEntry", "deleteJournalEntry"]) {
    subscribe(name, (document) => {
      if (document.getFlag(MODULE_ID, INVOICE_FLAG)) observe(refresh());
    });
  }
  subscribe("userConnected", apply);
  await refresh();
}

function retryButton(batchId, deliverBatch, filters) {
  let sending = false;
  return {
    action: "retry",
    label: translate("RetryBatch"),
    async callback() {
      if (sending) return;
      sending = true;
      try {
        batchNotice(await deliverBatch(batchId));
        await filters.refresh?.();
      } catch (error) {
        reportError(error);
      } finally {
        sending = false;
      }
    },
  };
}

export function openBatchTracking(batch, list, deliverBatch) {
  const subscriptions = [];
  const subscribe = (name, listener) => subscriptions.push([name, Hooks.on(name, listener)]);
  const filters = {};
  return dialog(
    "batch-tracking",
    translate("TrackingBatch", { name: batch.name }),
    {},
    [
      retryButton(batch.id, deliverBatch, filters),
      { action: "done", label: translate("Close"), callback: (event, button, app) => app.close() },
    ],
    {
      id: `${MODULE_ID}-batch-${batch.id}`,
      position: { width: 620 },
      form: { closeOnSubmit: false },
      render: (event, application) =>
        observe(startTracking(application, subscribe, batch, list, filters)),
      close: () => {
        for (const [name, hookId] of subscriptions) Hooks.off(name, hookId);
      },
    },
  );
}
