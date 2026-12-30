import { dialog } from "../blocks/dialog/dialogs.js";
import { observe, translate } from "../../infrastructure/foundry/client-messages.js";
import { mountStatistics, releaseStatistics } from "./statistics.js";

export function openStatistics(host, actions) {
  let root;

  return dialog(
    "statistics",
    translate(game.user.isGM ? "ManagerStatistics" : "MyStatistics"),
    {},
    [{ action: "done", label: translate("Close") }],
    {
      classes: ["invoices-dialog", "invoices-personal-statistics"],
      position: { width: 828 },
      close: () => releaseStatistics(root),
      render: (event, app) => {
        releaseStatistics(root);
        root = app.element.querySelector(".invoices-statistics")?.parentElement;
        if (root)
          observe(
            mountStatistics(root, host, actions, {
              active: () => app.rendered,
              resize: () => app.setPosition({ height: "auto" }),
            }),
          );
      },
    },
  );
}
