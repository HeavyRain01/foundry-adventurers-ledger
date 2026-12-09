import { dialog, reportError, translate } from "./dialogs.js";

function chooseItem(pick, effects) {
  let choosing = false;
  return async (event, button, application) => {
    if (choosing) return;
    const fields = new FormData(button.form);
    const uuid = fields.get("itemUuid").trim() || fields.get("worldItem");
    if (!uuid)
      return ui.notifications.warn(
        translate(effects ? "RewardSourceUnavailable" : "ItemSourceRequired"),
      );
    choosing = true;
    try {
      const error = await pick(uuid);
      if (error) return ui.notifications.warn(translate(error));
      await application.close();
    } catch (error) {
      reportError(error);
    } finally {
      choosing = false;
    }
  };
}

export function openItemPicker(title, pick, { effects = false, target } = {}) {
  const items = game.items
    .filter((item) => item.visible)
    .sort((first, second) => first.name.localeCompare(second.name));
  return dialog(
    "item-picker",
    translate(title),
    { effects, items: items.map(({ uuid, name }) => ({ uuid, name })) },
    [
      {
        action: "select",
        label: translate(effects ? "CatalogSelect" : "ChooseItem"),
        default: true,
        callback: chooseItem(pick, effects),
      },
    ],
    { form: { closeOnSubmit: false }, close: () => target?.isConnected && target.focus() },
  );
}
