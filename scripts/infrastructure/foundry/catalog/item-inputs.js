import { itemTender } from "../foundry-payment.js";
import { itemChargeTender } from "../../../domains/currencies/tenders/tender-core.js";

export async function itemSource(uuid) {
  if (typeof uuid !== "string" || !/(?:^|\.)Item\.[\w-]+$/.test(uuid)) return null;

  const doc = await foundry.utils.fromUuid(uuid).catch(() => null);

  if (!doc?.visible || doc.documentName !== "Item") return null;

  const tender = await itemTender(doc.uuid);

  if (!doc.visible) return null;

  return {
    uuid: doc.uuid,
    name: doc.name,
    icon: doc.img,
    item: tender && itemChargeTender(tender),
  };
}
