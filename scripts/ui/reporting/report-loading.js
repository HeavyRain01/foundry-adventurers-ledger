const firstLoads = new WeakMap();

export function loadReport(target, render) {
  if (firstLoads.has(target)) return firstLoads.get(target);
  if (target.firstElementChild) return render();

  const template = target
    .closest(".invoices-layout, .invoices-player-ledger")
    .querySelector("[data-report-loading-template]");
  const loading = template.content.firstElementChild.cloneNode(true);
  const pane = target.parentElement;

  pane.classList.add("invoices-report-loading-pane");
  target.before(loading);
  target.setAttribute("aria-busy", "true");

  const pending = paintLoading()
    .then(render)
    .finally(() => {
      firstLoads.delete(target);
      loading.remove();
      pane.classList.remove("invoices-report-loading-pane");
      target.removeAttribute("aria-busy");
    });

  firstLoads.set(target, pending);

  return pending;
}

function paintLoading() {
  if (document.hidden) return Promise.resolve();

  return new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
}
