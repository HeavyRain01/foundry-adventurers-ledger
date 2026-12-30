import { moveError } from "../../../domains/catalog/folders/folders-core.js";
import { observe, translate } from "../../../infrastructure/foundry/client-messages.js";

let drag;
let reset;

function begin(button, source) {
  button.addEventListener("dragstart", (event) => {
    drag = source;
    event.dataTransfer.setData("application/x-invoices-folder-move", source.id);
    event.dataTransfer.effectAllowed = "linkMove";
    button.closest(".invoices-grid-card").classList.add("invoices-folder-source");
  });
  button.addEventListener("dragend", () => {
    drag = null;
    reset?.();
    button.closest(".invoices-grid-card")?.classList.remove("invoices-folder-source");
  });
}

export function bindFolderDrag(target, source, context, recordId) {
  if (source) return begin(target, source);

  const hint =
    target.querySelector("[data-folder-hint]") ?? context.body.querySelector("[data-filter-count]");
  let original;
  const clear = () => {
    if (reset !== clear) return;
    reset = null;
    hint.textContent = original;
    delete target.dataset.moveState;
  };

  target.ondragover = (event) => {
    if (!drag || drag.kind !== context.kind) return;
    event.preventDefault();

    const error = moveError(context.index, drag, recordId);

    event.dataTransfer.dropEffect = error ? "none" : "move";
    if (reset === clear) return;
    reset?.();
    reset = clear;
    original = hint.textContent;
    target.dataset.moveState = error ? "blocked" : "ready";
    hint.textContent = translate(error ?? "Folders.Drop", {
      name: context.index.tree.get(recordId).name,
    });
  };
  target.ondragleave = (event) => {
    if (!target.contains(event.relatedTarget)) clear();
  };
  target.ondrop = (event) => drop(event, context, recordId);
}

function drop(event, context, recordId) {
  if (!drag || drag.kind !== context.kind) return;
  event.preventDefault();
  event.stopPropagation();
  reset?.();
  if (event.dataTransfer.getData("application/x-invoices-folder-move") === drag.id)
    observe(context.commit(context, drag, "move", recordId));
}
