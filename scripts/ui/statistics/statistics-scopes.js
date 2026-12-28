import { translate } from "../dialogs.js";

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
      key: "user",
      label: translate("HistoryUser"),
      options: choices(users, filters.user, "StatsAllUsers"),
    });
  if (users || actors.size > 1)
    scopes.push({
      key: "actor",
      label: translate("Actor"),
      options: choices(actors, filters.actor, "StatsAllActors"),
    });
  return scopes;
}
