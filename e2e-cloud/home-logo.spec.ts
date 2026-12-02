import { test, expect } from "@playwright/test";
import { mock, row, login, userA } from "./helpers";
import { navigateTo } from "../e2e/navigation";
import { activityReportFixture } from "../src/test/fixtures/activity-report";

for (const width of [1440, 390]) {
  test(`loggan återgår från dagläge och jobb till startsidans aktuella vecka ${width}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 1000 });
    const data = activityReportFixture();
    const f = await mock(page, row(data));
    await page.clock.setFixedTime(new Date("2026-12-02T10:00:00Z"));
    await page.goto("./?week=2026-11-02#main-content");
    await login(page);
    await expect(page.locator("[data-startup-state]")).toHaveCount(0);
    if (width === 390)
      await page
        .getByRole("button", { name: "Visa dagplanering", exact: true })
        .click();
    else
      await page
        .getByRole("group", { name: "Kalendervy", exact: true })
        .getByRole("button", { name: "Dag", exact: true })
        .click();
    await expect(page.locator(".mockup-workspace")).toHaveAttribute(
      "data-calendar-mode",
      "day",
    );
    await navigateTo(page, "Jobb");
    const logo = page.getByRole("link", {
      name: "Veckoverket – till startsidan",
      exact: true,
    });
    const home = new URL((await logo.getAttribute("href"))!, page.url()).href;
    await logo.click();
    await expect(page).toHaveURL(home);
    await expect(page.locator(".mockup-workspace")).toHaveAttribute(
      "data-view",
      "planner",
    );
    await expect(page.locator(".mockup-workspace")).toHaveAttribute(
      "data-calendar-mode",
      "week",
    );
    await expect(
      page.locator(width === 390 ? ".studio-appbar small" : ".masthead-week"),
    ).toContainText(width === 390 ? "V.49" : "Vecka 49");
    await expect(
      page.locator(width === 390 ? ".studio-week" : ".calendar-grid"),
    ).toBeVisible();
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
    await navigateTo(page, "Nätverk");
    await logo.focus();
    await page.keyboard.press("Enter");
    await expect(
      page
        .getByRole("navigation", { name: "Huvudnavigation" })
        .getByRole("button", { name: "Vecka", exact: true }),
    ).toHaveAttribute("aria-current", "page");
    expect(f.writes).toHaveLength(0);
    expect(f.documents.get(userA)!.data).toEqual(data);
    expect(f.errors).toEqual([]);
  });
}
