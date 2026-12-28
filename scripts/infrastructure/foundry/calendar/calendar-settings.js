import { LOCALE_PREFIX, MODULE_ID } from "../../../core/identity.js";
import {
  AUTOMATIC_GAME_TIME,
  DISABLED_GAME_TIME,
} from "../../../domains/calendar/game-time-core.js";

export const GAME_TIME_SETTING = "gameTimeProvider";

const localize = (key) => game.i18n.localize(`${LOCALE_PREFIX}.${key}`);

export const selection = () => game.settings.get(MODULE_ID, GAME_TIME_SETTING);

export const worldTime = () => game.time.worldTime;

export function registerCalendarSetting(time) {
  game.settings.register(MODULE_ID, GAME_TIME_SETTING, {
    name: `${LOCALE_PREFIX}.GameTimeProvider`,
    hint: `${LOCALE_PREFIX}.GameTimeProviderHint`,
    scope: "world",
    config: true,
    type: String,
    default: AUTOMATIC_GAME_TIME,
    choices: () => providerChoices(time, selection()),
  });
}

function providerChoices(time, selected) {
  const choices = {
    [AUTOMATIC_GAME_TIME]: localize("GameTimeAutomatic"),
    [DISABLED_GAME_TIME]: localize("GameTimeDisabled"),
  };

  for (const provider of time.list()) {
    if (provider.available) choices[provider.id] = provider.label;
  }
  if (!Object.hasOwn(choices, selected))
    choices[selected] = game.i18n.format(`${LOCALE_PREFIX}.GameTimeUnavailable`, { id: selected });

  return choices;
}
