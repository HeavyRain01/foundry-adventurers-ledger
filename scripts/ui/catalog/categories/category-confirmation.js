import { dialog } from "../../blocks/dialog/dialogs.js";
import { translate } from "../../../infrastructure/foundry/client-messages.js";

export function categoryDialogOptions(trigger, height) {
  const host = trigger.closest(".invoices-workspace") ?? trigger.closest("dialog");

  return {
    modal: true,
    classes: ["invoices-category-confirmation"],
    render: (event, application) => {
      if (!host?.isConnected) return;

      const bounds = host.getBoundingClientRect();
      const width = Math.min(460, bounds.width, window.innerWidth);
      const actualHeight = Math.max(height, application.element.offsetHeight);

      application.setPosition({
        width,
        left: Math.max(
          0,
          Math.min(window.innerWidth - width, bounds.left + (bounds.width - width) / 2),
        ),
        top: Math.max(
          0,
          Math.min(
            window.innerHeight - actualHeight,
            bounds.top + (bounds.height - actualHeight) / 2,
          ),
        ),
      });
    },
    close: () => trigger.isConnected && trigger.focus(),
  };
}

export function confirmCatalogAttachment(trigger, target, category, apply) {
  const place = target.kind === "place";
  const title = translate(place ? "PlaceAttach" : "LinkCategory");

  return dialog(
    "category-attach",
    title,
    {
      question: translate(place ? "PlaceAttachPrompt" : "CategoryAttachPrompt", {
        name: category.name,
        target: target.name,
      }),
    },
    [
      { action: "cancel", label: translate("Cancel"), default: true },
      {
        action: "attach",
        label: title,
        callback: () => {
          if (trigger.isConnected && !trigger.closest("[hidden]")) return apply();
        },
      },
    ],
    categoryDialogOptions(trigger, 178),
  );
}
