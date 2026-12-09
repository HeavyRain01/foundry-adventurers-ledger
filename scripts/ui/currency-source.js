import { isItemSource } from "../invoices/tender-core.js";
import { observe, translate } from "./dialogs.js";
import { bindTermDrop } from "./term-drop.js";

async function visibleItem(uuid) {
  if (!isItemSource(uuid)) return null;
  const item = await foundry.utils.fromUuid(uuid).catch(() => null);
  return item?.visible && item.documentName === "Item" ? item : null;
}

export function bindCurrencySource(form, onSource) {
  const { sourceUuid } = form.elements;
  const target = form.querySelector("[data-currency-drop]");
  const show = (name) => {
    target.textContent = translate("ReplaceCurrencyItem", { name });
    target.removeAttribute("aria-invalid");
  };
  const initial = sourceUuid.value;
  if (initial)
    observe(
      visibleItem(initial).then((item) => {
        if (sourceUuid.value !== initial) return;
        show(item?.name ?? translate("Unavailable"));
        onSource(item);
      }),
    );
  bindTermDrop(target, {
    pickerTitle: "ChooseCurrencyItem",
    resolve: visibleItem,
    add(item) {
      sourceUuid.value = item.uuid;
      sourceUuid.dispatchEvent(new Event("input", { bubbles: true }));
      show(item.name);
      onSource(item);
    },
  });
  return () => validateSource(form, target);
}

function validateSource(form, target) {
  const { kind, sourceUuid } = form.elements;
  if (kind.value !== "source" || isItemSource(sourceUuid.value)) return true;
  target.setAttribute("aria-invalid", "true");
  form.querySelector("[data-currency-validation]").textContent = translate("ItemSourceRequired");
  target.focus();
  return false;
}
