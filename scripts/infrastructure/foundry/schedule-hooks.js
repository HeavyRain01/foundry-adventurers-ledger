import { GAME_TIME_SETTING } from "./calendar/calendar-settings.js";

export function scheduleHooks(requestScan) {
  const scan = () => {
    if (game.ready) requestScan();
  };

  Hooks.on("updateWorldTime", scan);
  Hooks.on("userConnected", scan);
  Hooks.on("updateSetting", (setting) => {
    if (setting.key?.endsWith("." + GAME_TIME_SETTING)) scan();
  });
}
