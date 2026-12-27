const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const page = await browser.newPage({
      viewport: { width: 1366, height: 830 },
    });
    page.setDefaultTimeout(23000);
    page.on("pageerror", (e) => console.error(e.message));
    await page.goto(process.env.APP_URL || "http://127.0.0.1:8000/");
    await page.waitForSelector(".ideas button:enabled");
    await page.screenshot({ path: "desktop.png" });
    await page.getByRole("button", { name: "Menu", exact: true }).click();
    await page.locator("header .restaurant-toggle").click();
    const card = page.locator(".restaurant-card").first();
    const place = await card.locator("h3").innerText();
    const lookup = page.getByRole("searchbox", { name: "Search restaurants" });
    await lookup.fill(place);
    await card.getByText("View menu").click();
    assert.equal(await page.locator(".menu-group h3").innerText(), place);
    await page.locator(".menu-view").getByText("Restaurants", { exact: true }).click();
    assert.equal(await lookup.inputValue(), place);
    await page.getByRole("button", { name: "Menu", exact: true }).click();
    const search = page.getByRole("searchbox", { name: "Search menu" });
    await page.locator(".dish-row").first().waitFor();
    await page
      .getByLabel("Cuisine", { exact: true })
      .selectOption("South Indian");
    await page.getByLabel("Restaurant", { exact: true }).selectOption("R001");
    await search.fill("Mysore Masala Dosa");
    const dish = page.locator(".dish-row").first();
    await dish.getByRole("button", { name: /Add Mysore/ }).click();
    await page.locator("aside .item").first().waitFor();
    await page.setViewportSize({ width: 375, height: 812 });
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await dish.getByRole("button", { name: /Decrease/ }).click();
    await page.locator(".dish-actions button:enabled").first().waitFor();
    await page.getByRole("button", { name: "Clear filters" }).click();
    await search.fill("Mysore Masala Dosa");
    await dish.getByRole("button", { name: /Add Mysore/ }).click();
    await page.locator("header .mobile").click();
    await page.locator("aside.shown .item").first().waitFor();
    await page.locator("aside.shown .mobile").click();
    await dish.getByRole("button", { name: /Decrease/ }).click();
    await page.getByText("Back to chat").click();
    await page.setViewportSize({ width: 1366, height: 830 });
    console.log(
      "Desktop and mobile menu search, filters, cart and navigation passed",
    );
    await page.locator("header .city").click();
    assert.equal(
      await page.locator("input[name=lat],input[name=lng]").count(),
      0,
    );
    for (const [name, value] of Object.entries({
      building: "42B",
      floor: "3",
      street: "12th Main Road",
      area: "Indiranagar",
    })) {
      await page.locator("input[name=" + name + "]").fill(value);
    }
    await page.getByLabel("Phone number").fill("9876543210");
    await page.getByText("Add secondary address").click();
    await page.locator("[name=secondary_city]").selectOption("Mumbai");
    await page.locator("[name=secondary_street]").fill("Marine Drive");
    await page.getByText("Save preferences").click();
    await page.locator(".dialog").waitFor({ state: "hidden" });
    await page.locator("header .city").click();
    assert.equal(
      await page.getByLabel("Phone number").inputValue(),
      "9876543210",
    );
    assert.equal(
      await page.locator("[name=secondary_city]").inputValue(),
      "Mumbai",
    );
    assert.equal(
      await page.locator("[name=secondary_street]").inputValue(),
      "Marine Drive",
    );
    const picker = page.getByRole("combobox", { name: "Allergens" });
    assert.equal(await page.locator(".dialog input[type=checkbox]").count(), 0);
    await picker.selectOption("peanut");
    await picker.selectOption("tree_nut");
    assert.equal(await picker.locator("option[value=peanut]").count(), 0);
    await page.getByText("Save preferences").click();
    await page.locator(".dialog").waitFor({ state: "hidden" });
    await page.reload();
    await page.waitForSelector(".ideas button:enabled");
    await page.locator("header .city").click();
    for (const label of ["Peanut", "Tree nuts"]) {
      await page.getByRole("button", { name: "Remove " + label }).click();
    }
    assert.equal(await picker.locator("option").count(), 8);
    await page.getByText("Save preferences").click();
    await page.locator(".dialog").waitFor({ state: "hidden" });
    console.log(
      "Allergen dropdown, multi-selection, reload and removal passed",
    );
    const ask = async (text) => {
      const input = page.getByLabel("Message Genie");
      await input.fill(text);
      await input.press("Enter");
      await page.getByText(text, { exact: true }).waitFor();
      await page.waitForSelector(
        '.composer button[type="submit"]:enabled, .composer .primary:enabled',
      );
    };
    await ask("show me dosa options");
    await page.reload();
    await page.getByText("show me dosa options", { exact: true }).waitFor();
    await ask("the second one");
    assert(
      (await page.locator(".reply").last().innerText()).includes(
        "42B, Floor 3, 12th Main Road, Indiranagar",
      ),
    );
    await ask("make it two");
    assert((await page.locator(".reply").last().innerText()).includes("2 ×"));
    await ask("clear cart");
    await page.getByTitle("New chat").click();
    await page.getByText("Something spicy").click();
    await page.locator("article").last().getByText("Log in to order").click();
    assert.equal(await page.getByText("Yes, confirm").count(), 0);
    await page.getByText("Create an account").click();
    const email = "twiggy-test-" + Date.now() + "@example.invalid";
    await page.getByPlaceholder("Email").fill(email);
    const password = page.getByLabel("Password");
    await password.fill("weakpassword");
    assert(!(await password.evaluate((el) => el.checkValidity())));
    await password.fill("Safe!Pass9");
    await page.getByRole("button", { name: "Sign up", exact: true }).click();
    await page.locator(".dialog").waitFor({ state: "hidden" });
    await page.getByText("Complete profile to order").click();
    await page.locator('input[name="phone"]').fill("9876543210");
    await page.getByText("Save preferences").click();
    await page.getByText("Review order").click();
    const types = page.getByRole("combobox", { name: "Order type" });
    await types.waitFor();
    assert.deepEqual(await types.locator("option").allTextContents(), [
      "Choose an order type",
      "Dine in",
      "Takeaway",
      "Delivered",
    ]);
    assert.equal(await types.inputValue(), "");
    assert.equal(await page.getByText("Yes, confirm").count(), 0);
    await types.selectOption({ label: "Takeaway" });
    await page.getByText("Yes, confirm").waitFor();
    assert(
      (await page.locator(".reply").last().innerText()).includes("Takeaway"),
    );
    const tracking = page.waitForRequest((r) =>
      new URL(r.url()).pathname.startsWith("/api/events/"),
    );
    await page.getByText("Yes, confirm").click();
    const stream = await tracking;
    assert.equal(stream.method(), "GET");
    assert.equal(stream.postData(), null);
    await page.locator(".status").filter({ hasText: "ACCEPTED" }).waitFor();
    assert.equal(await page.locator('[role="alert"]').count(), 0);
    console.log("Bodyless tracking GET and live ACCEPTED status passed");
    for (const width of [320, 360, 390, 430, 768]) {
      await page.setViewportSize({ width, height: 844 });
      const header = page.locator("header");
      assert(await header.evaluate((el) => el.scrollWidth <= el.clientWidth));
      for (const name of ["New chat", "Menu", "Orders", "Cart"]) {
        assert(await header.getByText(name, { exact: true }).isVisible());
      }
    }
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
