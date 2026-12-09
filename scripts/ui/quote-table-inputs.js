import { observe, translate } from "./dialogs.js";
import { updateQuoteInputs } from "./quote-input-overrides.js";

function rows(form) {
  return form.querySelectorAll(
    "[data-service-inputs]:not(:disabled) [data-quote-table], [data-custom-table-result]:not([hidden]) [data-quote-table]",
  );
}

export function quoteDraws(form) {
  return Object.fromEntries(
    Array.from(rows(form), (row) => [
      row.dataset.inputName,
      {
        tableId: row.dataset.quoteTable,
        value: row.dataset.value,
        ...(row.dataset.drawHtml && { html: row.dataset.drawHtml }),
      },
    ]),
  );
}

function show(row, status, drawResult) {
  const button = row.querySelector("[data-table-draw]");
  const rolledText = drawResult?.value ?? drawResult;
  if (drawResult?.html) row.dataset.drawHtml = drawResult.html;
  else delete row.dataset.drawHtml;
  row.dataset.drawStatus = status;
  if (rolledText != null) row.dataset.value = rolledText;
  else delete row.dataset.value;
  row.querySelector("[data-table-result]").textContent =
    rolledText ?? translate(status === "drawing" ? "QuoteDrawing" : "CatalogTableUnavailable");
  button.disabled = status === "drawing";
  button.textContent = translate(status === "error" ? "QuoteRetryDraw" : "CatalogReroll");
  row.dispatchEvent(new Event("input", { bubbles: true }));
}

function bindQuoteSources(form, service, start) {
  if (form.elements.serviceId) {
    updateQuoteInputs(form, service);
    for (const key of ["serviceId", "variantId", "attachmentId"])
      form.elements[key].addEventListener("change", () => {
        if (updateQuoteInputs(form, service) || key === "serviceId") start();
      });
  }
}

export function bindQuoteDraws(form, service, initial) {
  let revision = 0;
  async function draw(row) {
    const attempt = revision;
    const button = row.querySelector("[data-table-draw]");
    const restoreFocus = button === document.activeElement;
    show(row, "drawing");
    const rolledText = await service.draw(row.dataset.quoteTable);
    if (revision !== attempt) return;
    show(row, rolledText ? "ready" : "error", rolledText || undefined);
    if (restoreFocus && document.activeElement === document.body) button.focus();
  }
  function start(saved) {
    revision++;
    for (const row of rows(form)) {
      const rolledText = saved?.[row.dataset.inputName];
      if ((typeof rolledText === "string" && rolledText) || rolledText?.html)
        show(row, "ready", rolledText);
      else observe(draw(row));
    }
  }
  bindQuoteSources(form, service, start);
  form.addEventListener("click", ({ target }) => {
    const button = target.closest("[data-table-draw]");
    if (button && !button.disabled) observe(draw(button.closest("[data-quote-table]")));
  });
  start({ ...initial?.inputs, ...initial?.tableDraws });
  return start;
}
