export async function capturePriceColumns(form, info) {
  await form.evaluate((element) => {
    element.style.inlineSize = "1000px";
  });
  await form
    .locator("[data-service-category]")
    .screenshot({ path: info.outputPath("service-category-1000.png") });
  await form
    .locator("[data-catalog-prices]")
    .screenshot({ path: info.outputPath("price-columns-1000.png") });
}

export async function captureRewardColumns(form, info) {
  const rewards = form.locator("[data-rewards]");
  await rewards.getByRole("spinbutton", { name: /silver/i }).fill("2");
  await rewards.getByRole("spinbutton", { name: /gold/i }).focus();
  await rewards.screenshot({ path: info.outputPath("reward-columns-488.png") });
}
