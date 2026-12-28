export function foundryNotices(noticeContent, changedFields) {
  async function send(notice) {
    if (game.messages.has(notice.id)) return;

    const content = await noticeContent(notice);
    const message = await foundry.documents.ChatMessage.create(
      { _id: notice.id, whisper: [notice.user], content },
      { keepId: true },
    );

    if (!message) throw Error("Could not deliver schedule notification.");
  }

  return { send, changedFields, newId: () => foundry.utils.randomID() };
}
