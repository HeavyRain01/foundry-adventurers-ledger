import { batchNotice, openBatchTracking } from "./batch-tracking.js";
import { bindCatalogQuote } from "./catalog-composer.js";
import { bindComposer, composeOptions, composerPanel, invoiceForm } from "./composer.js";
import { bindCustomPreview } from "./custom-preview.js";
import { observe, reportError, translate } from "./dialogs.js";
import { bindPairFilters } from "./pair-filters.js";
import { renderDialogContent } from "./templates/dom.js";

function choicePairs({ actors, recipients }) {
  const names = new Map(actors.map(({ id: actorId, name }) => [actorId, name]));
  return recipients.map(({ id: recipientId, name, actorId }) => ({
    recipientId,
    recipientName: name,
    actorId,
    actorName: names.get(actorId),
  }));
}

function submitQuote(form, pairs, submit, { catalog, preview }) {
  const currentQuote = catalog
    ? bindCatalogQuote(form, { revision: 0, busy: false, refit: () => {} }, catalog)
    : null;
  const expected = currentQuote ? null : bindCustomPreview(form, preview, invoiceForm);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const values = new FormData(form);
    const selected = values.getAll("batchPair").map((index) => pairs[index]);
    if (!currentQuote) return observe(submit(invoiceForm(form), selected, expected()));
    const quote = currentQuote();
    if (!quote) return;
    const details = {
      ...quote.details,
      groupName: values.get("groupName"),
      repeatDays: values.get("repeatDays"),
    };
    observe(submit(details, selected, quote.snapshot));
  });
}

async function bindBatchPicker(settings, form, pairs) {
  const picker = settings.querySelector("[data-batch-picker]");
  const actor = form.elements.namedItem("actorId");
  const recipient = form.elements.namedItem("recipientId");
  const apply = await bindPairFilters(
    picker,
    pairs,
    (actorId, recipientId) => actor.value !== actorId || recipient.value !== recipientId,
  );
  actor.addEventListener("change", apply);
  recipient.addEventListener("change", apply);
  picker.addEventListener("invoicesPresenceChanged", apply);
}

async function mountForm(target, seriesMode, submit, catalog, preview) {
  const options = {
    ...(catalog ? catalog.options() : composeOptions()),
    seriesMode,
    batchMode: !seriesMode,
  };
  const error = options.error || (!options.actors.length && "NoEligibleActors");
  const { body, form } = await composerPanel(options, error);
  if (form) {
    if (!catalog) bindComposer(form);
    const pairs = choicePairs(options);
    const settings = await renderDialogContent("issuance-settings", { ...options, pairs });
    form.querySelector("[data-compose-extra]").replaceChildren(settings);
    submitQuote(form, pairs, submit, { catalog: catalog?.service, preview });
    await bindBatchPicker(settings, form, pairs);
  }
  target.replaceChildren(body);
}

function busyAction(callback) {
  let busy = false;
  return async (...parameters) => {
    if (busy) return;
    busy = true;
    try {
      return await callback(...parameters);
    } catch (error) {
      reportError(error);
    } finally {
      busy = false;
    }
  };
}

function seriesView(service, calendar) {
  return {
    async records() {
      const calendarAvailable = calendar.available();
      return (await service.listSeries()).map((series) => ({ ...series, calendarAvailable }));
    },
    selector: "[data-link-series]",
    async open(button) {
      const link = await calendar.link(button.dataset.linkSeries);
      if (link.error) ui.notifications.warn(translate(link.error));
      else ui.notifications.info(translate("CalendarTriggerSaved"));
    },
    async save(details, pairs, expected) {
      const series = await service.createSeries(details, pairs, expected);
      if (series.error) {
        ui.notifications.warn(translate(series.error));
        return false;
      }
      ui.notifications.info(translate("SeriesCreated"));
      return true;
    },
  };
}

function batchesView(service, list) {
  async function open(batchId) {
    const batch = (await service.listBatches()).find((record) => record.id === batchId);
    if (batch) await openBatchTracking(batch, list, service.deliverBatch);
  }
  return {
    records: service.listBatches,
    selector: "[data-track-batch]",
    open: (button) => open(button.dataset.trackBatch),
    async save(details, pairs, expected) {
      const batch = await service.sendBatch(details, pairs, expected);
      batchNotice(batch);
      if (!batch.batchId) return false;
      await open(batch.batchId);
      return true;
    },
  };
}

function bindForms(body, seriesMode, catalog, view, refresh, preview) {
  const manual = body.querySelector("[data-issuance-composer]");
  const service = body.querySelector("[data-issuance-service]");
  const toggle = body.querySelector("[data-toggle-issuance]");
  const save = busyAction(async (target, source, submit, parameters) => {
    if (!(await view.save(...parameters))) return;
    await mountForm(target, seriesMode, submit, source, preview);
    await refresh();
  });
  let mounting;
  function ensureForm() {
    if (mounting) return mounting;
    const target = service.hidden ? manual : service;
    if (target.querySelector("form")) return;
    const source = service.hidden ? undefined : catalog;
    const submit = (...parameters) => save(target, source, submit, parameters);
    mounting = mountForm(target, seriesMode, submit, source, preview).finally(() => {
      mounting = undefined;
      if ((service.hidden ? manual : service) !== target) return ensureForm();
    });
    return mounting;
  }
  toggle.addEventListener("click", () => {
    service.hidden = !service.hidden;
    manual.hidden = !service.hidden;
    toggle.textContent = translate(service.hidden ? "UseCatalogQuote" : "UseCustomQuote");
    observe(ensureForm());
  });
  return ensureForm;
}

function listRefresh(target, view, seriesMode) {
  const open = busyAction(async (button) => {
    await view.open(button);
    if (seriesMode) await refresh();
  });
  async function refresh() {
    target.replaceChildren(
      await renderDialogContent("issuance-list", { records: await view.records() }),
    );
    for (const button of target.querySelectorAll(view.selector))
      button.addEventListener("click", () => observe(open(button)));
  }
  return refresh;
}

function mountView(view, seriesMode, catalog, preview) {
  const panels = new WeakMap();
  async function mount(target) {
    const body = await renderDialogContent("issuance", {});
    const refresh = listRefresh(body.querySelector("[data-issuance-list]"), view, seriesMode);
    const ensureForm = bindForms(body, seriesMode, catalog, view, refresh, preview);
    target.replaceChildren(body);
    return () => Promise.all([refresh(), ensureForm()]);
  }
  return async (target) => {
    if (!panels.has(target)) panels.set(target, mount(target));
    const refresh = await panels.get(target);
    await refresh();
  };
}

export function groupedIssuanceViews(service, calendar, list, catalog, preview) {
  return {
    series: mountView(seriesView(service, calendar), true, catalog, preview),
    batches: mountView(batchesView(service, list), false, catalog, preview),
  };
}
