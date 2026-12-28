import { MODULE_ID } from "../../core/identity.js";
import { DELIVERY_OPTION } from "../../domains/notifications/notification-options-core.js";
import { JOURNAL_EVENT } from "./history-hooks.js";
import { observe } from "./client-messages.js";

const ARRIVAL_FLAG = "arrival";
const CHIME_VOLUME = 0.65;

export const viewer = () => ({ id: game.user?.id, isGM: game.user?.isGM });

export const isGM = (userId) => game.users.get(userId)?.isGM;

export function currentGM() {
  const { id: userId } = viewer();

  return () => !!userId && game.user?.isGM && game.user.id === userId;
}

export async function whisper({ recipient, invoices }, content) {
  if (isGM(recipient) !== false) return;

  await foundry.documents.ChatMessage.create(
    {
      whisper: [recipient],
      content,
      sound: null,
      flags: { [MODULE_ID]: { [ARRIVAL_FLAG]: invoices } },
    },
    { notify: false, scroll: false },
  );
}

export function playChime() {
  try {
    const src = "modules/" + MODULE_ID + "/sounds/invoice-chime.wav";
    const playing = foundry.audio.AudioHelper.play(
      { src, volume: CHIME_VOLUME, loop: false },
      false,
    );

    Promise.resolve(playing).catch(() => {});
  } catch {
    // The browser may block audio before the first user gesture.
  }
}

export function registerNotificationHooks({ issued, shared, response, arrival }) {
  Hooks.on("renderChatMessageHTML", (message, element) => {
    if (game.user.isGM) return observe(response(message, element, currentGM()));

    const ids = message.getFlag(MODULE_ID, ARRIVAL_FLAG);

    if (message.author?.isGM && Array.isArray(ids) && message.whisper.includes(game.user.id))
      arrival(ids, element);
  });

  Hooks.on(JOURNAL_EVENT.CREATE, (document, options, creator) => {
    if (game.ready && !options.ledgerMigration) observe(issued(document, creator));
  });
  Hooks.on(JOURNAL_EVENT.UPDATE, (document, changes, options, creator) => {
    if (!game.ready) return;
    if (options[DELIVERY_OPTION.REMINDER])
      observe(issued(document, creator, { accessChange: true, reminder: true }));
    else if (options[DELIVERY_OPTION.ISSUED]) observe(issued(document, creator));
    else if (!game.user.isGM && shared(document))
      observe(issued(document, creator, { accessChange: true }));
  });
}
