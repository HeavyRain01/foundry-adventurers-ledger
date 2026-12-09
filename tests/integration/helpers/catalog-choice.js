export async function selectEntry(dialog, field, pattern, index = 0) {
  if (field === "Category") {
    await dialog.locator("[data-category-target]").press("Enter");
    const browser = dialog.getByRole("dialog", { name: "Choose category" });
    await browser.getByRole("searchbox").fill(pattern);
    const choice = browser.getByRole("button", { name: pattern, exact: true }).nth(index);
    const id = await choice.getAttribute("data-category-choice");
    await choice.press("Enter");
    return id;
  }
  const key = { Service: "serviceId", Place: "attachmentId", Variant: "variantId" }[field];
  const trigger = dialog.locator(`[data-quote-field="${key}"]:visible`);
  if (key && (await trigger.count())) {
    const option = dialog
      .locator(`select[name="${key}"] option:not(:disabled)`)
      .filter({ hasText: pattern })
      .nth(index);
    const id = await option.getAttribute("value");
    await trigger.click();
    const browser = dialog.locator("[data-quote-browser]");
    await browser.getByRole("searchbox").fill(await option.getAttribute("data-name"));
    await browser.locator(`[data-quote-result="${id}"]`).click();
    return id;
  }
  const select = dialog.getByRole("combobox", { name: new RegExp(`^${field}\\b`) });
  const option = select.locator("option").filter({ hasText: pattern }).nth(index);
  const entryId = await option.getAttribute("value");
  await select.selectOption(entryId);
  return entryId;
}
