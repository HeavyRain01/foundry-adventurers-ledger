import { REPORT_GROUP } from "./statistics-filters-core.js";

const PARTICIPANT_PALETTE = Object.freeze([
  "#80d4c3",
  "#baa8ef",
  "#efa76a",
  "#91b7ef",
  "#eac576",
  "#e98ea3",
  "#acd27c",
  "#83cde9",
  "#da98dc",
]);

// Reserve colors before filtering so a change of rank, mode or scope keeps the same swatches.
export function participantColors(invoices) {
  const colors = new Map();

  for (const [group, field] of [
    [REPORT_GROUP.ACTOR, "actorId"],
    [REPORT_GROUP.USER, "recipientId"],
  ]) {
    const ids = new Set(invoices.map(({ snapshot }) => snapshot[field]));

    for (const [index, participantId] of [...ids].sort().entries()) {
      const hue = (index * 137.508) % 360;
      const color = PARTICIPANT_PALETTE[index] ?? "hsl(" + hue.toFixed(2) + " 64% 72%)";

      colors.set(group + ":" + participantId, color);
    }
  }

  return colors;
}
