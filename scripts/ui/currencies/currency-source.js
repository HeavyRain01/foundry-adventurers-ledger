import { visibleCurrencyItem } from "../../infrastructure/foundry/foundry-currencies.js";
import { isItemSource, TENDER_MATCH } from "../../domains/currencies/tenders/tender-core.js";
import { observe, translate } from "../../infrastructure/foundry/client-messages.js";
import { bindTermDrop } from "../blocks/term-editor/term-drop.js";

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
      visibleCurrencyItem(initial).then((item) => {
        if (sourceUuid.value !== initial) return;
        show(item?.name ?? translate("Unavailable"));
        onSource(item);
      }),
    );
  bindTermDrop(target, {
    resolve: visibleCurrencyItem,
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

  if (kind.value !== TENDER_MATCH.SOURCE || isItemSource(sourceUuid.value)) return true;
  target.setAttribute("aria-invalid", "true");
  form.querySelector("[data-currency-validation]").textContent = translate("ItemSourceRequired");
  target.focus();

  return false;
}
