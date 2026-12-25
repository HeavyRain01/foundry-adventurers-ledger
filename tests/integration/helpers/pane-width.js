import { matchPaneWidth } from "./place-detail.js";
import { expect } from "@playwright/test";

export async function compareWidth(invoice, info, width, columns, name) {
  const page = invoice.page();
  const stage = page.locator(".invoices-workspace .invoices-stage");
  const extra = await stage.evaluate(
    (node) =>
      window.innerWidth -
      node.clientWidth +
      parseFloat(getComputedStyle(node).paddingLeft) +
      parseFloat(getComputedStyle(node).paddingRight),
  );
  await page.setViewportSize({
    width: Math.round(width * columns + extra + 16 * (columns - 1)),
    height: 1320,
  });
  await matchPaneWidth(invoice, page, width, columns);
  await expect
    .poll(() => invoice.evaluate((node) => node.scrollWidth - node.clientWidth))
    .toBeLessThan(2);
  await info.attach(name, {
    body: await stage.screenshot({
      animations: "disabled",
      style: "#tooltip,#notifications{visibility:hidden}",
    }),
    contentType: "image/png",
  });
}

export async function narrowInvoice(invoice, width) {
  await invoice.evaluate((element, pixels) => {
    const pane = element.closest("[data-manager-panel]");
    pane.style.inlineSize = pixels + "px";
    pane.style.maxInlineSize = pixels + "px";
    pane.style.minInlineSize = pixels + "px";
    pane.style.height = "1420px";
    pane.closest(".application").style.height = "1540px";
  }, width);
  expect(await invoice.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThan(2);
}
