import { readFileSync } from "node:fs";
import { join } from "node:path";

function fixture([moduleId, variable, baseline]) {
  const key = "E2E_FOUNDRY_" + variable;
  const source = process.env[key];
  const pinned = process.env[key + "_VERSION"] ?? baseline;
  const manifest = source && JSON.parse(readFileSync(join(source, "module.json"), "utf8"));

  if (manifest?.id !== moduleId || manifest.version !== pinned)
    throw Error(`Calendar fixtures require ${moduleId} ${pinned}.`);

  return [moduleId, source];
}

export function calendarModules({ withCalendaria, withReborn, withTimekeeping, withMini }) {
  const modules = [];

  if (withCalendaria)
    modules.push(["calendaria", "CALENDARIA", "1.4.11"], ["3ds-atlas", "ATLAS", "1.5.6"]);
  if (withReborn) modules.push(["foundryvtt-simple-calendar-reborn", "REBORN", "2.6.1"]);
  if (withTimekeeping) modules.push(["simple-timekeeping", "TIMEKEEPING", "3.1.0"]);
  if (withMini) modules.push(["wgtgm-mini-calendar", "MINI_CALENDAR", "11.0.2"]);

  return modules.map(fixture);
}
