import { dialog, reportError, translate } from "./dialogs.js";

function chooseItem(pick) {
  let choosing = false;
  return async (event, button, application) => {
    if (choosing) return;
    const fields = new FormData(button.form);
    const uuid = fields.get("itemUuid").trim() || fields.get("worldItem");
    if (!uuid) return ui.notifications.warn(translate("ItemSourceRequired"));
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

export function openItemPicker(title, pick) {
  const items = game.items
    .filter((item) => item.visible)
    .sort((first, second) => first.name.localeCompare(second.name));
  return dialog(
    "item-picker",
    translate(title),
    { items: items.map(({ uuid, name }) => ({ uuid, name })) },
    [
      {
        action: "select",
        label: translate("ChooseItem"),
        default: true,
        callback: chooseItem(pick),
      },
    ],
    { form: { closeOnSubmit: false } },
  );
}
