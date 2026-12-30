import { bindTermLinks, revisionTerms } from "./catalog-term-display.js";
import { revisionFields } from "./revision-fields.js";
import { revisionStates } from "../../../core/revisions.js";
import { observe, translate } from "../../../infrastructure/foundry/client-messages.js";
import { renderDialogContent } from "../../templates/dom.js";

function rowContext(row, fields, previous, canRestore) {
  const { number, timestamp, author, restoredFrom } = row;
  const changes = revisionFields(fields, previous);

  return {
    number,
    canRestore,
    created: !previous,
    label: translate("ScheduleVersion", { number }),
    date: timestamp && new Date(timestamp).toLocaleString(game.i18n.lang),
    author: game.users.get(author)?.name ?? author ?? "—",
    origin: restoredFrom && translate("RevisionFrom", { number: restoredFrom }),
    confirmation: translate("RevisionConfirm", { number }),
    changes,
  };
}

function bindRestore(row, restore, fields, number) {
  const button = row.querySelector("[data-restore-version]");

  if (!button) return;

  const confirm = row.querySelector("[data-confirm-version]");
  const cancel = row.querySelector("[data-cancel-version]");
  const open = row.querySelector("[data-open-version]");

  button.onclick = () => {
    button.hidden = true;
    confirm.hidden = false;
    cancel.focus();
  };
  cancel.onclick = () => {
    confirm.hidden = true;
    button.hidden = false;
    button.focus();
  };
  open.onclick = () => {
    if (game.user.isGM && open.isConnected) observe(restore(structuredClone(fields), number));
  };
}

function revisionContext(versions, restore, requested, fields) {
  const rows = versions.map((row, index) =>
    rowContext(
      row,
      fields[index],
      fields[index - 1],
      Boolean(restore && index < versions.length - 1),
    ),
  );

  return {
    historyOpen: Boolean(requested),
    versions: rows.reverse().map((row) => ({ ...row, expanded: requested === row.number })),
    unavailable:
      requested &&
      !rows.some((row) => row.number === requested) &&
      translate("RevisionUnavailable", { number: requested }),
    count:
      versions.length &&
      translate(versions.length === 1 ? "RevisionSingle" : "RevisionCount", {
        count: versions.length,
      }),
  };
}

export async function appendHistory(host, versions = [], restore, requested, project) {
  if (!game.user.isGM) return;

  const fields = revisionStates(versions);
  const context = revisionContext(
    versions,
    restore,
    requested,
    project ? fields.map(project) : fields,
  );
  const columns = await revisionTerms(context.versions);
  const body = await renderDialogContent("revision-history", context);

  bindTermLinks(body, columns);

  const toggle = body.querySelector(".invoices-revision-history__toggle");

  toggle.addEventListener("keydown", (event) => {
    if (event.key !== " ") return;
    event.preventDefault();
    event.stopPropagation();
    if (!event.repeat) toggle.click();
  });
  for (const [index, row] of [...body.querySelectorAll("[data-revision]")].reverse().entries())
    bindRestore(row, restore, fields[index], versions[index].number);
  host.append(body.firstElementChild);
  if (requested && host.isConnected) focusRevision(host);
}

function focusRevision(host) {
  const target = host.querySelector("[data-revision-unavailable], [data-revision][open] > summary");

  target?.focus({ preventScroll: true });
  target?.scrollIntoView({ block: "center" });
}
