import { MODULE_ID } from "../../core/identity.js";
import {
  INVOICE_FLAG,
  SERIES_FLAG,
  BATCH_FLAG,
  SHARED_FLAG,
} from "../persistence/journals/journal-records-core.js";

export const JOURNAL_EVENT = Object.freeze({
  CREATE: "createJournalEntry",
  UPDATE: "updateJournalEntry",
  DELETE: "deleteJournalEntry",
});

const HISTORY_FLAGS = [INVOICE_FLAG, SERIES_FLAG, BATCH_FLAG, SHARED_FLAG];

export function watchHistoryRecords(refresh) {
  function notify(entry) {
    if (HISTORY_FLAGS.some((flag) => entry.getFlag(MODULE_ID, flag))) refresh();
  }

  const hooks = Object.values(JOURNAL_EVENT).map((event) => [event, Hooks.on(event, notify)]);

  return () => {
    for (const [event, handle] of hooks) Hooks.off(event, handle);
  };
}
