import { REPORT_GROUP } from "../../domains/reporting/statistics/statistics-filters-core.js";
import { translate } from "../../infrastructure/foundry/client-messages.js";

function choices(names, selected, all) {
  const entries = [...names].sort((first, second) => first[1].localeCompare(second[1]));

  return [
    { key: "", label: translate(all), selected: !selected },
    ...entries.map(([key, label]) => ({ key, label, selected: key === selected })),
  ];
}

export function statisticsScopes({ users, actors }, filters) {
  const scopes = [];

  if (users)
    scopes.push({
      key: REPORT_GROUP.USER,
      label: translate("HistoryUser"),
      options: choices(users, filters.user, "StatsAllUsers"),
    });
  if (users || actors.size > 1)
    scopes.push({
      key: REPORT_GROUP.ACTOR,
      label: translate("Actor"),
      options: choices(actors, filters.actor, "StatsAllActors"),
    });

  return scopes;
}
