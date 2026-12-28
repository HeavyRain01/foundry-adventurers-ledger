import { JOURNAL_EVENT } from "../infrastructure/foundry/history-hooks.js";
import { MODULE_ID } from "../core/identity.js";
import {
  arrivalGroups,
  groupArrivals,
  unseenArrival,
  reminderArrivals,
  receiptTokens,
} from "../invoices/arrival-core.js";
import { sharedEnvelope } from "../invoices/foundry-shared.js";
import { observe } from "../ui/dialogs.js";
import { noticeContext, playerNotices } from "../ui/invoice-notice.js";
import { renderTemplate } from "../ui/templates.js";

async function whisper({ recipient, invoices, reminder }) {
  if (!game.users.get(recipient) || game.users.get(recipient).isGM) return;

  const content = await renderTemplate(
    "invoice-notice",
    noticeContext(invoices, undefined, reminder),
  );

  await foundry.documents.ChatMessage.create(
    {
      whisper: [recipient],
      content,
      sound: null,
      flags: { [MODULE_ID]: { arrival: invoices } },
    },
    { notify: false, scroll: false },
  );
}

function bindWhisper(message, element, visit) {
  const ids = message.getFlag(MODULE_ID, "arrival");

  if (!message.author?.isGM || !Array.isArray(ids) || !message.whisper.includes(game.user.id))
    return;

  const button = element.querySelector("[data-notice-view]");

  if (button) button.onclick = () => observe(visit(ids));
}

export function registerInvoiceAlerts({ vault, shared }, actions) {
  const { notify, visit } = playerNotices({ ...actions, shared });
  const player = deliveryReceipts(notify);
  const enqueue = groupArrivals((group, tokens) =>
    observe(game.user.isGM ? whisper(group) : player.deliver(group, tokens)),
  );

  async function issued(document, creator, accessChange = false, reminder = false) {
    if (!game.ready || !game.users.get(creator)?.isGM) return;
    if (game.user.isGM && creator !== game.user.id) return;

    const record = sharedEnvelope(document)
      ? await shared.read(document)
      : await vault.read(document);

    if (!record) return;
    if (!game.user.isGM) return player.receive(record, enqueue, accessChange);

    const arrivals = reminder ? reminderArrivals(record) : arrivalGroups(record);

    for (const arrival of arrivals) enqueue(arrival);
  }

  bindArrivals(issued);
  Hooks.on("renderChatMessageHTML", (message, element) => bindWhisper(message, element, visit));

  return async () => {
    if (game.user.isGM) return;

    const records = (await actions.list()).map((row) => row.shared || row);

    player.resume(records, enqueue);
  };
}

function bindArrivals(issued) {
  Hooks.on(JOURNAL_EVENT.CREATE, (document, options, creator) => {
    if (!options.ledgerMigration) observe(issued(document, creator));
  });
  Hooks.on(JOURNAL_EVENT.UPDATE, (document, changes, options, creator) => {
    if (options.ledgerReminder) observe(issued(document, creator, true, true));
    else if (options.ledgerIssued) observe(issued(document, creator));
    else if (!game.user.isGM && sharedEnvelope(document)) observe(issued(document, creator, true));
  });
}

const RECEIPTS = "arrivalReceipts";

function deliveryReceipts(notify) {
  const received = new Set();
  const deliver = receiptWriter(notify, received);

  function receive(record, enqueue, catchUp) {
    const recipient = game.user.id;

    if (!record.arrivalToken && !catchUp) {
      const live = arrivalGroups(record).find((row) => row.recipient === recipient);

      if (live) enqueue(live);

      return;
    }

    const row = unseenArrival(record, recipient, received);

    if (!row) return;

    const token = row.reminderToken ?? record.arrivalToken;

    if (game.user.getFlag(MODULE_ID, RECEIPTS)?.includes?.(token)) return;
    enqueue({ ...row, receipts: receiptTokens(record, recipient) });
  }

  function resume(records, enqueue) {
    restoreReceipts(received, records);
    for (const record of records) receive(record, enqueue, true);
  }

  return { receive, resume, deliver };
}

function receiptWriter(notify, received) {
  let writes = Promise.resolve();

  return async (group, tokens) => {
    await notify(group);
    for (const token of tokens) received.add(token);
    writes = writes
      .catch(() => {})
      .then(() => game.user.setFlag(MODULE_ID, RECEIPTS, [...received]));
    await writes;
  };
}

function restoreReceipts(received, records) {
  const saved = game.user.getFlag(MODULE_ID, RECEIPTS);

  if (!Array.isArray(saved)) return;

  const pending = new Set(records.flatMap((record) => receiptTokens(record, game.user.id)));

  for (const token of saved) if (pending.has(token)) received.add(token);
}
