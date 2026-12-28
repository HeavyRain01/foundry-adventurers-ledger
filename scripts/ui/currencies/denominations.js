import { denominations } from "../../core/denominations.js";
import { translate } from "../../infrastructure/foundry/client-messages.js";

export function readPieces(form) {
  return [...form.querySelectorAll("[data-piece]")].map((row) => ({
    name: row.querySelector("[name=pieceName]").value,
    value: row.querySelector("[name=pieceValue]").value,
  }));
}

export function refreshPieces(form) {
  const box = form.querySelector("[data-pieces]");
  const mode = form.elements.fractional;

  box.hidden = box.disabled = !mode.checked || mode.disabled;

  const rows = readPieces(form);
  const pieces = denominations(rows);
  const valid = box.hidden || !!pieces?.length;
  const error = valid ? "" : translate("Conversion.PieceError");
  const hint = box.querySelector("output");

  hint.textContent =
    error || translate("Conversion.Minimum", { amount: pieces?.at(-1)?.value ?? 1 });
  hint.classList.toggle("invoices-denominations__error", !valid);
  mode.setCustomValidity(error);
  for (const field of box.querySelectorAll("input"))
    field.setAttribute("aria-invalid", String(!valid));
  box.querySelector("[data-add-piece]").disabled = rows.length >= 99;
}

export function bindPieces(form) {
  const box = form.querySelector("[data-pieces]");
  const rows = box.querySelector("[data-pieces-list]");

  box.addEventListener("click", (event) => {
    const button = event.target.closest("button");

    if (!button) return;
    if (button.hasAttribute("data-add-piece")) {
      const row = box.querySelector("template").content.firstElementChild.cloneNode(true);

      rows.append(row);
      row.querySelector("input").focus();
    } else if (button.hasAttribute("data-remove-piece")) {
      const row = button.closest("[data-piece]");
      const focus = row.nextElementSibling ?? row.previousElementSibling;

      row.remove();
      (focus?.querySelector("input") ?? box.querySelector("[data-add-piece]")).focus();
    }
    refreshPieces(form);
  });
}
