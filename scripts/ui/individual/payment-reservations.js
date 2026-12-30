import { dialog } from "../blocks/dialog/dialogs.js";
import { reportError, translate } from "../../infrastructure/foundry/client-messages.js";

export function openPaymentReservations(release) {
  if (!game.user.isGM) return;

  return dialog(
    "reservations",
    translate("PaymentReservations"),
    {},
    [
      {
        action: "release",
        label: translate("ReleaseReservations"),
        callback: async (event, button, application) => {
          if (!new FormData(button.form).has("confirmGMClosed"))
            return ui.notifications.warn(translate("ConfirmRequired"));
          try {
            const releaseStatus = await release();

            if (releaseStatus === "OtherGMsActive")
              return ui.notifications.warn(translate(releaseStatus));
            ui.notifications.info(translate(releaseStatus));
            await application.close();
          } catch (error) {
            reportError(error);
          }
        },
      },
    ],
    { form: { closeOnSubmit: false } },
  );
}
