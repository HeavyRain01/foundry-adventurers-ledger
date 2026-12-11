import { commonTimes } from "../invoices/mass-reminder-core.js";
import { reminderValue } from "../invoices/reminder-format-core.js";
import { translate } from "./dialogs.js";

const rows = [
  ["issue", "EventCreated"],
  ["latest", "ReminderLatest"],
  ["issueElapsed", "ReminderTimeIssue"],
  ["latestElapsed", "ReminderTimeLatest"],
];

function timeCell(times, key, heading) {
  const recorded = times[key];
  const available = recorded !== undefined;
  const clock = translate(key.endsWith("Game") ? "HistoryGameTime" : "ReminderRealWorld");
  const label = translate("ReminderTimeLabel", { heading, clock });
  if (!available) return { key, label, disabled: true };
  return { key, label, value: reminderValue(key, recorded, game.i18n.lang) };
}

function reminderRows(times) {
  return rows.map(([key, title]) => {
    const heading = translate(title);
    return {
      heading,
      cells: ["Real", "Game"].map((clock) => timeCell(times, key + clock, heading)),
    };
  });
}

export function selectedDates(times) {
  if (!times) return [];
  return reminderRows(times).flatMap((row) => row.cells.filter((cell) => !cell.disabled));
}

export function reminderFormContext(invoice, capture, invoices = [invoice]) {
  const times = commonTimes(invoices, { timestamp: Date.now(), gameTime: capture() });
  const rows = reminderRows(times).filter((row) => row.cells.some((cell) => !cell.disabled));
  const columns = ["ReminderRealWorld", "HistoryGameTime"].flatMap((key, index) =>
    rows.some((row) => !row.cells[index].disabled) ? [{ index, heading: translate(key) }] : [],
  );
  return {
    denied: invoice.status === "denied",
    columns,
    rows: rows.map((row) => ({
      heading: row.heading,
      cells: columns.map(({ index }) => row.cells[index]),
    })),
  };
}
