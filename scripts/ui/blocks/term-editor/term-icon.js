import { observe, translate } from "../../../infrastructure/foundry/client-messages.js";

export function labelTransactionItem(row, name) {
  if (!row.matches(".invoices-transaction-item")) return;
  row
    .querySelector("[data-item-quantity]")
    .setAttribute("aria-label", translate("ItemQuantityNamed", { name }));
  row
    .querySelector("[data-term-remove]")
    .setAttribute("aria-label", translate("ItemRemoveNamed", { name }));
}

export function bindTermIcon(row) {
  const image = row.querySelector("[data-term-icon]");

  if (!image) return;

  const select = row.querySelector("select");
  const sync = () => {
    const path = select.selectedOptions[0]?.dataset.icon;

    image.hidden = !path;
    if (path) image.src = path;
  };

  select.addEventListener("change", sync);
  sync();
}

export function bindTermDocument(row, uuid) {
  row.querySelector("[data-term-document]")?.addEventListener("click", () => observe(openSource()));

  async function openSource() {
    const source = await foundry.utils.fromUuid(uuid).catch(() => null);

    if (source?.visible && row.isConnected) await source.sheet?.render({ force: true });
  }
}
