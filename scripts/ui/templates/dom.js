import { bindInputTables } from "../blocks/input-table-links/input-table-links.js";
import { openArtworkPreview } from "../blocks/artwork-preview/artwork-preview.js";
import { renderDescriptions } from "../blocks/rich-description/descriptions.js";
import { renderTemplate } from "./registry.js";

export async function renderDialogContent(name, templateContext = {}) {
  const targetElement = document.createElement("div");

  targetElement.innerHTML = await renderTemplate(name, templateContext);
  if (name === "catalog-inputs") bindInputTables(targetElement);
  if (name === "statistics")
    targetElement
      .querySelector("[data-layout-tools]")
      .replaceWith(
        ...(await renderDialogContent("statistics-layout-tools", templateContext)).children,
      );
  if (name === "history-rows") await renderHistoryLists(targetElement, templateContext);

  const trail = targetElement.querySelector("[data-card-breadcrumb]");

  if (trail)
    trail.replaceWith(
      ...(await renderDialogContent("card-breadcrumb", templateContext.breadcrumb)).children,
    );

  const metadata = targetElement.querySelector("[data-catalog-metadata]");

  if (metadata)
    metadata.replaceChildren(await renderDialogContent("catalog-metadata", templateContext));
  await renderArtworkButtons(targetElement);

  const detail = targetElement.querySelector("[data-service-detail-blocks]");

  if (detail)
    detail.replaceWith(
      ...(await renderDialogContent("service-detail-blocks", templateContext.service)).children,
    );
  await renderCatalogBlocks(targetElement, templateContext);
  await renderTermFields(targetElement, templateContext);
  await renderDescriptions(targetElement, templateContext.descriptionViewer);

  return targetElement;
}

export async function appendInvoiceActions(element) {
  const menu = element.querySelector('[data-action="control"]')?.closest("menu");

  if (!menu || menu.querySelector("[data-invoice-actions]")) return false;

  const targetElement = document.createElement("template");

  targetElement.innerHTML = await renderTemplate("actions", {});
  if (!menu.isConnected || menu.querySelector("[data-invoice-actions]")) return false;

  const notes = menu.querySelector('[data-control="notes"]')?.closest("li");

  if (notes) notes.after(targetElement.content);
  else menu.append(targetElement.content);

  return true;
}

async function renderCatalogBlocks(targetElement, templateContext) {
  for (const [selector, block] of [
    ["[data-catalog-inputs]", "catalog-inputs"],
    ["[data-variation-rows]", "variation-rows"],
    ["[data-shared-media]", "catalog-media"],
    ["[data-catalog-media]", "service-media"],
  ]) {
    const slot = targetElement.querySelector(selector);

    if (slot) slot.replaceWith(...(await renderDialogContent(block, templateContext)).children);
  }
}

async function renderArtworkButton(slot) {
  const name = slot.dataset.catalogArtwork;
  const image = slot.getAttribute("src");
  const targetElement = document.createElement("template");

  targetElement.innerHTML = await renderTemplate("invoices-image-preview-button", {
    name,
    image,
    placement: slot.className,
  });

  const button = targetElement.content.firstElementChild;

  button.addEventListener("click", () => {
    openArtworkPreview(button, image, name).catch((error) => ui.notifications.error(error.message));
  });
  slot.replaceWith(button);
}

function renderArtworkButtons(body) {
  return Promise.all(
    Array.from(body.querySelectorAll("img[data-catalog-artwork]"), renderArtworkButton),
  );
}

async function renderHistoryLists(element, context) {
  const detail = context.overview ?? context.record;

  for (const slot of element.querySelectorAll("[data-history-list]")) {
    const list =
      slot.dataset.historyList === "delivery"
        ? detail.delivery
        : {
            heading: game.i18n.localize("INVOICES.HistoryPrevious"),
            previous: true,
            rows: detail.previous,
          };

    slot.replaceWith(...(await renderDialogContent("history-transaction-list", list)).children);
  }
}

async function renderTermFields(targetElement, templateContext) {
  const columns = templateContext.serviceForm;
  const rewardFields = targetElement.querySelector("[data-reward-fields]");

  if (rewardFields) {
    const rewards = await renderDialogContent("term-editor", {
      ...templateContext,
      currencyColumns: columns,
      itemTiles: columns,
      currencies: templateContext.rewardCurrencies,
      rewardEditor: true,
      legacyOverride: !templateContext.variationPrice && !templateContext.serviceForm,
    });

    rewardFields.replaceChildren(...rewards.children);
  }

  const priceFields = targetElement.querySelector("[data-service-price-fields]");

  if (priceFields) {
    const prices = await renderDialogContent("term-editor", {
      ...templateContext,
      currencyColumns: columns,
      itemTiles: columns,
      currencies: templateContext.priceCurrencies,
    });

    priceFields.replaceChildren(...prices.children);
  }
}
