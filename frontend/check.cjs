const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const page = await browser.newPage({
      viewport: { width: 1366, height: 830 },
    });
    page.setDefaultTimeout(12000);
    page.on("pageerror", (e) => console.error(e.message));
    await page.goto(process.env.APP_URL || "http://127.0.0.1:8000/");
    await page.waitForSelector(".ideas button:enabled");
    await page.screenshot({ path: "desktop.png" });
    await page.getByText("Something spicy").click();
    await page.getByText("Yes, confirm").waitFor();
    await page.getByText("Yes, confirm").click();
    await page.locator(".status").waitFor();
    await page.setViewportSize({ width: 390, height: 844 });
    console.log(
      await page.evaluate(() => [
        innerWidth,
        document.documentElement.scrollWidth,
        ...Array.from(document.querySelectorAll("*"))
          .filter((x) => x.getBoundingClientRect().right > innerWidth)
          .map((x) => x.tagName + " " + x.className),
      ]),
    );
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await page.locator("header .mobile").click();
    await page.locator("aside.shown").waitFor();
    console.log("Desktop preview, checkout, status and mobile cart passed");
  } finally {
    await browser.close();
  }
})();
