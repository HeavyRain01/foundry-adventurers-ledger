import { journalDescription } from "../../../foundry/description-html.js";
import { decodeNative } from "./native-core.js";

export function issuedFields(stored, fallback) {
  const { snapshot } = decodeNative("invoice", stored);
  const { description = "", descriptionFormat, image, recipientId } = snapshot;
  const content = journalDescription(description ?? "", descriptionFormat);
  const name = (
    snapshot.title ||
    snapshot.catalog?.service?.name ||
    content.text ||
    fallback
  ).slice(0, 200);
  const pages = [];

  if (description) pages.push({ name, type: "text", text: { content: content.html, format: 1 } });

  const artwork = image || snapshot.catalog?.service?.image;

  if (artwork) pages.push({ name, type: "image", src: artwork });

  return {
    name,
    pages,
    ownership: { default: 0, [recipientId]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER },
  };
}
