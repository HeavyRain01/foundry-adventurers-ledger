import { folderLevel } from "../catalog/folders-core.js";
import { translate } from "./dialogs.js";

export function resultHeading(body, index, location, count) {
  const { folderId, depth } = location;
  const template = body.querySelector(depth ? "[data-result-folder]" : "[data-result-here]");
  const heading = template.content.firstElementChild.cloneNode(true);
  const matches = translate(count === 1 ? "Folders.Match" : "Folders.Matches", { count });
  const summary = heading.querySelector("small");
  summary.textContent = matches;
  if (depth) {
    const path = folderLevel(index, folderId)
      .trail.map((node) => node.name)
      .join(" / ");
    heading.dataset.folderJump = folderId;
    heading.querySelector("span").textContent = path;
    summary.textContent +=
      " \u00b7 " + translate(depth === 1 ? "Folders.Level" : "Folders.Levels", { depth });
  }
  return heading;
}

export function filterCatalogCards(body, context, selector, query, accept) {
  const { rows, index } = context;
  for (const heading of body.querySelectorAll(".invoices-folder-results")) heading.remove();
  for (const folder of body.querySelectorAll("[data-folder-card]")) folder.hidden = !!query;
  const matches = new Map();
  let visible = 0;
  for (const [position, card] of body.querySelectorAll(selector).entries()) {
    const row = rows[position],
      location = row.location;
    card.hidden = (!query && !!location?.depth) || !accept(row);
    if (card.hidden) continue;
    visible++;
    if (!query || !location) continue;
    if (!matches.has(location.folderId))
      matches.set(location.folderId, { card, location, count: 0 });
    matches.get(location.folderId).count++;
  }
  for (const { card, location, count } of matches.values())
    card.before(resultHeading(body, index, location, count));
  return visible;
}
