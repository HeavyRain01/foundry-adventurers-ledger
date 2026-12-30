import { observe, translate } from "../../infrastructure/foundry/client-messages.js";
import { renderDialogContent } from "../templates/dom.js";
import { layoutNameError, windowSettings } from "./saved-layout-core.js";

export function displayName(name) {
  const builtIn = translate("LayoutDefault");

  if (name === null) return builtIn;

  return layoutNameError([], name, builtIn) === "LayoutReserved"
    ? translate("LayoutLegacyName", { name })
    : name;
}

export function layoutError(root, key) {
  const error = root.querySelector("[data-layout-error]");

  error.hidden = !key;
  error.textContent = key ? translate(key) : "";

  const input = root.querySelector('[name="layoutName"]');

  if (input) input.setAttribute("aria-invalid", String(!!key && key !== "LayoutWriteFailed"));
}

export function layoutSummary(layout, details = false) {
  const frame = windowSettings(layout.frame);
  const size = frame.fullScreen ? translate("LayoutFull") : translate("LayoutDimensions", frame);
  const panes = translate(
    ["", "LayoutOnePane", "LayoutTwoPanes", "LayoutThreePanes"][layout.columns],
  );
  const summary = translate("LayoutSummary", { panes, size });

  return details && !frame.fullScreen
    ? translate("LayoutPosition", { ...frame, summary })
    : summary;
}

function contents(action, { name, startup, layout }) {
  if (action === "rename")
    return {
      heading: translate("LayoutRename"),
      rename: true,
      name,
      detail: translate("LayoutKeepSettings"),
      confirm: translate("LayoutRenameConfirm"),
    };
  if (action === "delete")
    return {
      heading: translate("LayoutDelete"),
      destructive: true,
      message: translate("LayoutDeleteMessage", { name }),
      detail: translate(startup === name ? "LayoutFallback" : "LayoutKeepOpen"),
      confirm: translate("LayoutDeleteConfirm"),
    };

  return {
    heading: translate("LayoutUpdate"),
    message: translate("LayoutReplace", { name }),
    summary: layoutSummary(layout, true),
    detail: translate(layout.frame.sidebar ? "ToggleSidebarSpace" : "LayoutNoSidebar"),
    confirm: translate("LayoutUpdateConfirm"),
  };
}

function bindDialog(dialog, action, context, commit) {
  const cancel = dialog.querySelector("[data-layout-cancel]");
  const input = dialog.querySelector("input");
  const form = dialog.querySelector("form");

  cancel.onclick = () => dialog.close();
  dialog.onkeydown = (event) => event.stopPropagation();
  if (input) input.oninput = () => layoutError(dialog);
  form.onsubmit = (event) => {
    event.preventDefault();

    const name = input?.value.trim();
    const error =
      input && layoutNameError(context.saved, name, translate("LayoutDefault"), context.name);

    if (error) {
      layoutError(dialog, error);

      return input.focus();
    }
    observe(confirmChange(dialog, () => commit(action, context.name, name ?? context.layout)));
  };
  dialog.showModal();
  (input ?? cancel).focus();
  input?.select();
}

async function confirmChange(dialog, save) {
  if (dialog.inert) return;
  dialog.inert = true;
  dialog.oncancel = (event) => event.preventDefault();
  try {
    await save();
    dialog.close("saved");
  } catch {
    layoutError(dialog, "LayoutWriteFailed");
  } finally {
    dialog.inert = false;
    dialog.oncancel = null;
    if (dialog.open) dialog.querySelector("input,button")?.focus();
  }
}

export async function layoutDialog(root, action, context, commit) {
  const content = await renderDialogContent("layout-dialog", contents(action, context));

  if (!root.isConnected || root.querySelector(".invoices-layout-dialog")) return false;

  const dialog = content.querySelector("dialog");

  root.append(dialog);

  const closed = new Promise((resolve) => {
    dialog.onclose = () => {
      dialog.remove();
      resolve(dialog.returnValue === "saved");
    };
  });

  bindDialog(dialog, action, context, commit);

  return closed;
}
