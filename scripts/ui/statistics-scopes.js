import { translate } from "./dialogs.js";

function choices(invoices, idField, nameField, selected, all) {
  const names = new Map(invoices.map(({ snapshot }) => [snapshot[idField], snapshot[nameField]]));
  const entries = [...names].sort((first, second) => first[1].localeCompare(second[1]));
  return [
    { key: "", label: translate(all), selected: !selected },
    ...entries.map(([key, label]) => ({ key, label, selected: key === selected })),
  ];
}

export function statisticsScopes(visible, state) {
  const isGM = game.user.isGM;
  const users = choices(visible, "recipientId", "recipientName", state.user, "StatsAllUsers");
  if (!isGM || !users.some((row) => row.key === state.user)) state.user = "";
  const userRows = visible.filter(
    ({ snapshot }) => !state.user || snapshot.recipientId === state.user,
  );
  if (!userRows.some(({ snapshot }) => snapshot.actorId === state.actor)) state.actor = "";
  const actors = choices(userRows, "actorId", "actorName", state.actor, "StatsAllActors");
  const scopes = [];
  if (isGM) scopes.push({ key: "user", label: translate("HistoryUser"), options: users });
  if (isGM || actors.length > 2)
    scopes.push({ key: "actor", label: translate("Actor"), options: actors });
  return {
    scopes,
    rows: userRows.filter(({ snapshot }) => !state.actor || snapshot.actorId === state.actor),
  };
}
