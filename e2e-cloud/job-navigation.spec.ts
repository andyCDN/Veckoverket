import { test, expect, type Page } from "@playwright/test";
import { mock, row, login, userA } from "./helpers";
import { navigateTo } from "../e2e/navigation";
import { activityReportFixture } from "../src/test/fixtures/activity-report";
import { reviewJobFixture } from "../src/test/fixtures/job-review";

const navigation = (page: Page) =>
  page.getByRole("navigation", { name: "Navigering i jobbvyn", exact: true });
const detail = (page: Page) =>
  page.getByRole("region", { name: "Ansökans detaljer", exact: true });
const list = (page: Page) =>
  page.getByRole("region", { name: "Jobblista", exact: true });
const report = (page: Page) =>
  page.getByRole("region", {
    name: "Rapportunderlag till Arbetsförmedlingen",
    exact: true,
  });

async function setup(page: Page, width: number) {
  await page.setViewportSize({ width, height: 1000 });
  const data = activityReportFixture();
  const f = await mock(page, row(data));
  await page.clock.setFixedTime(new Date("2026-12-02T10:00:00Z"));
  await page.route("**/jobbspaning.json*", (route) =>
    route.fulfill({
      json: {
        updatedAt: "2026-12-02T08:00:00Z",
        jobs: [
          reviewJobFixture(),
          reviewJobFixture({
            role: "Utredare",
            organization: "Myndigheten",
            url: "https://example.org/another-job",
          }),
          reviewJobFixture({
            role: "Forskningsingenjör i kvantsäker kommunikation",
            organization: "Forskningsinstitutet",
            url: "https://example.org/outside-job",
          }),
        ],
      },
    }),
  );
  await page.goto("./");
  await login(page);
  await navigateTo(page, "Jobb");
  return { f, data };
}

async function assertNavigation(page: Page, selected: string) {
  const group = navigation(page).getByRole("group", { name: "Jobbverktyg", exact: true });
  for (const [label, pattern] of [["Mina jobb", /^Sök \(/], ["Jobbspaning", /^Sålla(?: \(|$)/], ["Mitt urval", /^Välj \(/]] as const) {
    const button = group.getByRole("button", {name: pattern});
    await expect(button).toBeVisible();
    await expect(button).toHaveAttribute("aria-pressed", String(selected === label));
  }
  await expect(navigation(page).getByRole("button", {name: "Rapportunderlag", exact: true})).toHaveAttribute("aria-pressed", String(selected === "Rapportunderlag"));
  const heights = await group.getByRole("button").evaluateAll(buttons => buttons.map(button => button.getBoundingClientRect().height));
  expect(new Set(heights).size).toBe(1);
  expect(Math.min(...heights)).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
}

for (const width of [1440, 390]) {
  test(`huvudval och verktyg finns kvar inne i ansökan och sökningen bevaras ${width}`, async ({
    page,
  }) => {
    const { f, data } = await setup(page, width);
    const focus = list(page).getByRole("region", {
      name: "Veckoprioritering",
      exact: true,
    });
    await expect(focus).toBeVisible();
    await list(page)
      .getByLabel("Sök jobb", { exact: true })
      .fill("Arbetsgivare draft");
    await list(page)
      .getByRole("article", {
        name: "Utredare · Arbetsgivare draft",
        exact: true,
      })
      .getByRole("button", { name: "Utredare", exact: true })
      .click();
    await expect(detail(page)).toBeVisible();
    await assertNavigation(page, "Mina jobb");
    await page.evaluate(() => window.scrollTo(0, 1200));
    await expect
      .poll(async () => (await navigation(page).boundingBox())!.y)
      .toBeLessThan(12);
    await expect
      .poll(async () => (await navigation(page).boundingBox())!.y)
      .toBeGreaterThanOrEqual(0);
    await navigation(page).getByText("Fler verktyg", { exact: true }).click();
    await navigation(page)
      .getByRole("button", { name: "CV för jobbmatchning", exact: true })
      .click();
    const modal = page.getByRole("dialog", {
      name: "CV för jobbmatchning",
      exact: true,
    });
    await expect(modal).toBeVisible();
    await modal
      .getByRole("button", { name: "Stäng dialog", exact: true })
      .click();
    await expect(detail(page)).toBeVisible();
    await expect(navigation(page).locator("details")).toHaveJSProperty(
      "open",
      false,
    );
    await navigation(page)
      .getByRole("button", { name: "Till jobblistan", exact: true })
      .click();
    await expect(
      list(page).getByLabel("Sök jobb", { exact: true }),
    ).toHaveValue("Arbetsgivare draft");
    await list(page)
      .getByRole("article")
      .getByRole("button", { name: "Utredare", exact: true })
      .click();
    await navigation(page)
      .getByRole("button", { name: /^Sålla(?: \(|$)/ })
      .click();
    await expect(detail(page)).toHaveCount(0);
    await assertNavigation(page, "Jobbspaning");
    await navigation(page)
      .getByRole("button", { name: /^Sök \(/ })
      .click();
    await expect(
      list(page).getByLabel("Sök jobb", { exact: true }),
    ).toHaveValue("Arbetsgivare draft");
    await expect(detail(page)).toHaveCount(0);
    await navigation(page).getByText("Fler verktyg", { exact: true }).click();
    await navigation(page)
      .getByRole("button", { name: "Deadlines och planering", exact: true })
      .click();
    await assertNavigation(page, "Mina jobb");
    await expect(navigation(page)).toContainText(
      "Mina jobb / Deadlines och planering",
    );
    await navigation(page)
      .getByRole("button", { name: "Till jobblistan", exact: true })
      .click();
    await navigation(page).scrollIntoViewIfNeeded();
    await page.screenshot({ path: `test-results/job-navigation-${width}.png` });
    if (width === 390) {
      await page.setViewportSize({ width: 320, height: 850 });
      await assertNavigation(page, "Mina jobb");
    }
    expect(f.writes).toHaveLength(0);
    expect(f.documents.get(userA)!.data).toEqual(data);
    expect(f.errors).toEqual([]);
  });

  test(`jobb från spaningen återgår till samma urval även efter omladdning ${width}`, async ({
    page,
  }) => {
    const { f, data } = await setup(page, width);
    await navigation(page)
      .getByRole("button", { name: /^Sålla(?: \(|$)/ })
      .click();
    const watch = page.getByRole("region", {
      name: "Jobbspaning",
      exact: true,
    });
    await page.getByRole("navigation", { name: "Navigering i jobbvyn", exact: true }).getByRole("button", { name: /^Sålla(?: \(|$)/ }).click();
    await watch
      .getByRole("article", {
        name: "Politiskt sakkunnig · Förbundet",
        exact: true,
      })
      .getByRole("button", { name: "Intressant", exact: true })
      .click();
    await page.getByRole("navigation", { name: "Navigering i jobbvyn", exact: true }).getByRole("button", { name: /^Välj \(/ }).click();
    await watch
      .getByRole("article", {
        name: "Politiskt sakkunnig · Förbundet",
        exact: true,
      })
      .getByRole("button", { name: "Påbörja ansökan", exact: true })
      .click();
    await expect(detail(page)).toBeVisible();
    await expect(
      navigation(page).getByRole("button", {
        name: "Till jobbspaningen",
        exact: true,
      }),
    ).toBeVisible();
    await expect
      .poll(() => f.documents.get(userA)!.data.applications!.length)
      .toBe(data.applications!.length + 1);
    await page.reload();
    await navigateTo(page, "Jobb");
    await expect(detail(page)).toBeVisible();
    await navigation(page)
      .getByRole("button", { name: "Till mitt urval", exact: true })
      .click();
    await assertNavigation(page, "Mitt urval");
    await page.getByRole("navigation", { name: "Navigering i jobbvyn", exact: true }).getByRole("button", { name: /^Sålla(?: \(|$)/ }).click();
    await expect(
      watch.getByRole("article", {
        name: "Utredare · Myndigheten",
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      watch.getByRole("article", {
        name: "Politiskt sakkunnig · Förbundet",
        exact: true,
      }),
    ).toHaveCount(0);
    await watch.getByRole("button", { name: /^Bortsorterade/ }).click();
    await page.reload();
    await navigateTo(page, "Jobb");
    await expect(
      watch.getByRole("button", { name: /^Bortsorterade/ }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(
      watch.getByRole("article", {
        name: "Forskningsingenjör i kvantsäker kommunikation · Forskningsinstitutet",
        exact: true,
      }),
    ).toBeVisible();
    expect(f.documents.get(userA)!.data.weeks).toEqual(data.weeks);
    expect(f.errors).toEqual([]);
  });

  test(`ansökan öppnas från rapporten och återgår till rätt månad ${width}`, async ({
    page,
  }) => {
    const { f, data } = await setup(page, width);
    await navigation(page)
      .getByRole("button", { name: "Rapportunderlag", exact: true })
      .click();
    await report(page)
      .getByRole("button", { name: "Föregående rapportmånad", exact: true })
      .click();
    await expect(
      report(page).getByLabel("Rapportmånad", { exact: true }),
    ).toHaveValue("2026-10");
    await report(page)
      .getByRole("button", { name: "Öppna ansökan", exact: true })
      .click();
    await expect(detail(page)).toContainText("Arbetsgivare october");
    await assertNavigation(page, "Mina jobb");
    await navigation(page)
      .getByRole("button", { name: "Till rapportunderlaget", exact: true })
      .click();
    await expect(
      report(page).getByLabel("Rapportmånad", { exact: true }),
    ).toHaveValue("2026-10");
    await assertNavigation(page, "Rapportunderlag");
    await navigation(page).getByText("Fler verktyg", { exact: true }).click();
    await navigation(page)
      .getByRole("button", { name: "CV för jobbmatchning", exact: true })
      .click();
    await page
      .getByRole("dialog", { name: "CV för jobbmatchning", exact: true })
      .getByRole("button", { name: "Stäng dialog", exact: true })
      .click();
    await expect(
      report(page).getByLabel("Rapportmånad", { exact: true }),
    ).toHaveValue("2026-10");
    expect(f.writes).toHaveLength(0);
    expect(f.documents.get(userA)!.data).toEqual(data);
    expect(f.errors).toEqual([]);
  });
}

test("arbetsfiltret bevaras och tre huvudvyer fungerar", async ({page}) => {
  const {f} = await setup(page, 390);
  await list(page).getByLabel("Typ av nästa steg").selectOption("draft");
  await page.reload();
  await navigateTo(page, "Jobb");
  await expect(list(page).getByLabel("Typ av nästa steg")).toHaveValue("draft");
  await navigation(page).getByRole("button", {name: /^Sålla(?: \(|$)/}).click();
  await assertNavigation(page, "Jobbspaning");
  await navigation(page).getByRole("button", {name: /^Välj \(/}).click();
  await assertNavigation(page, "Mitt urval");
  await navigation(page).getByRole("button", {name: "Rapportunderlag", exact: true}).click();
  await assertNavigation(page, "Rapportunderlag");
  expect(f.writes).toHaveLength(0);
  expect(f.errors).toEqual([]);
});
