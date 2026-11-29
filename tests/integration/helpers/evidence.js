export async function captureUI(page, testInfo, name) {
  await page.evaluate(
    () =>
      new Promise((done) => {
        globalThis.requestAnimationFrame(() => globalThis.requestAnimationFrame(done));
      }),
  );
  await testInfo.attach(name, {
    body: await page.screenshot({ animations: "disabled" }),
    contentType: "image/png",
  });
  const rendering = await page.evaluate(() => {
    const app = globalThis.canvas?.app;
    const graphics = app?.renderer?.gl;
    const extension = graphics?.getExtension("WEBGL_debug_renderer_info");
    return {
      renderer: extension ? graphics.getParameter(extension.UNMASKED_RENDERER_WEBGL) : null,
      tickerFPS: app?.ticker?.FPS ?? null,
    };
  });
  await testInfo.attach(`${name}-rendering`, {
    body: JSON.stringify(rendering),
    contentType: "application/json",
  });
}
