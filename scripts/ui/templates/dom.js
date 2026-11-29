import { renderDescriptions } from "../descriptions.js";
import { renderTemplate } from "../templates.js";

export async function renderDialogContent(name, templateContext) {
  const targetElement = document.createElement("div");
  targetElement.innerHTML = await renderTemplate(name, templateContext);
  const metadata = targetElement.querySelector("[data-catalog-metadata]");
  if (metadata)
    metadata.replaceChildren(await renderDialogContent("catalog-metadata", templateContext));
  const rewardFields = targetElement.querySelector("[data-reward-fields]");
  if (rewardFields) {
    const rewards = await renderDialogContent("rewards", templateContext);
    rewardFields.replaceChildren(...rewards.children);
  }
  await renderDescriptions(targetElement);
  return targetElement;
}

export async function appendInvoiceActions(element, isGM) {
  const settings = element.querySelector("section.settings");
  if (!settings || element.querySelector("[data-invoice-actions]")) return false;
  const targetElement = document.createElement("template");
  targetElement.innerHTML = await renderTemplate("actions", { isGM });
  if (element.querySelector("[data-invoice-actions]")) return false;
  settings.after(targetElement.content);
  return true;
}
