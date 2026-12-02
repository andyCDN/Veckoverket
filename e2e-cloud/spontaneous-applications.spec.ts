import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { mock, row, login, userA } from "./helpers";
import { navigateTo } from "../e2e/navigation";
import { activityReportFixture } from "../src/test/fixtures/activity-report";

const report = (page: Page) =>
  page.getByRole("region", {
    name: "Rapportunderlag till Arbetsförmedlingen",
    exact: true,
  });
const form = (page: Page) =>
  page.getByRole("dialog", { name: "Registrera spontanansökan", exact: true });
async function setup(page: Page, width: number) {
  await page.setViewportSize({ width, height: 1000 });
  const data = activityReportFixture(),
    f = await mock(page, row(data));
  await page.clock.setFixedTime(new Date("2026-12-02T10:00:00Z"));
  let externalReads = 0;
  await page.route("**/functions/v1/**", (route) => {
    externalReads++;
    return route.abort();
  });
  await page.goto("./");
  await login(page);
  await navigateTo(page, "Jobb");
  return { data, f, externalReads: () => externalReads };
}
async function fill(page: Page, date: string) {
  await form(page)
    .getByLabel("Arbetsgivare", { exact: true })
    .fill("Nya Föreningen");
  await form(page)
    .getByLabel("Yrkesroll", { exact: true })
    .fill("Verksamhetsutvecklare");
  await form(page).getByLabel("Ansökan skickad", { exact: true }).fill(date);
  await form(page)
    .getByLabel("Arbetsort (valfritt)", { exact: true })
    .fill("Stockholm");
}

for (const width of [1440, 390]) {
  test(`spontanansökan kan väljas från den vanliga Lägg till jobb-knappen ${width}`, async ({
    page,
  }) => {
    const { data, f, externalReads } = await setup(page, width);
    await page
      .getByRole("button", { name: "Lägg till jobb", exact: true })
      .click();
    const capture = page.getByRole("dialog", {
      name: "Lägg till jobb",
      exact: true,
    });
    const choices = capture.getByRole("group", {
      name: "Typ av ansökan",
      exact: true,
    });
    await expect(
      choices.getByRole("button", { name: "Jobb från annons", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(
      choices.getByRole("button", { name: "Spontanansökan", exact: true }),
    ).toBeVisible();
    await page.screenshot({
      path: `test-results/spontaneous-entry-${width}.png`,
    });
    await choices
      .getByRole("button", { name: "Spontanansökan", exact: true })
      .click();
    await expect(capture).toHaveCount(0);
    await expect(form(page)).toBeVisible();
    expect(f.writes).toHaveLength(0);
    await fill(page, "2026-11-18");
    await form(page)
      .getByRole("button", { name: "Spara spontanansökan", exact: true })
      .click();
    await expect(form(page)).toHaveCount(0);
    await page
      .getByRole("button", { name: "Rapportunderlag", exact: true })
      .click();
    await expect(
      report(page).getByRole("article", {
        name: "2026-11-18 · Verksamhetsutvecklare · Nya Föreningen",
        exact: true,
      }),
    ).toContainText("Spontanansökan");
    await expect
      .poll(() => f.documents.get(userA)!.data.applications!.length)
      .toBe(data.applications!.length + 1);
    expect(f.documents.get(userA)!.data.weeks).toEqual(data.weeks);
    expect(externalReads()).toBe(0);
    expect(f.errors).toEqual([]);
  });

  test(`spontanansökan registreras utan annons och följer med till månadsrapport och export ${width}`, async ({
    page,
  }) => {
    const { data, f, externalReads } = await setup(page, width);
    const list = page.getByRole("region", { name: "Jobblista", exact: true });
    await list
      .getByRole("button", { name: "Registrera spontanansökan", exact: true })
      .click();
    await expect(
      form(page).getByLabel("Ansökan skickad", { exact: true }),
    ).toHaveValue("2026-12-02");
    await expect(
      form(page).getByLabel("Ansökan skickad", { exact: true }),
    ).toHaveAttribute("max", "2026-12-02");
    await fill(page, "2026-11-18");
    await form(page)
      .getByRole("button", { name: "Spara spontanansökan", exact: true })
      .click();
    await expect(form(page)).toHaveCount(0);
    const detail = page.getByRole("region", {
      name: "Ansökans detaljer",
      exact: true,
    });
    await expect(detail).toContainText("Spontanansökan · skickad 2026-11-18");
    await expect(detail).toContainText("Ansökan är skickad");
    await expect(
      detail.getByText("Börja med annonsunderlaget", { exact: true }),
    ).toHaveCount(0);
    await detail
      .getByRole("button", { name: "Till jobblistan", exact: true })
      .click();
    await expect(
      list.getByRole("button", { name: /^Väntar på svar/ }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(
      list.getByRole("article", {
        name: "Verksamhetsutvecklare · Nya Föreningen",
        exact: true,
      }),
    ).toContainText("Spontanansökan");
    await page
      .getByRole("button", { name: "Rapportunderlag", exact: true })
      .click();
    const entry = report(page).getByRole("article", {
      name: "2026-11-18 · Verksamhetsutvecklare · Nya Föreningen",
      exact: true,
    });
    await expect(entry).toContainText("Spontanansökan");
    await expect(entry.getByRole("checkbox")).toBeChecked();
    await report(page)
      .getByRole("button", { name: "Visa text att kopiera", exact: true })
      .click();
    await expect(
      report(page).getByLabel("Textunderlag", { exact: true }),
    ).toHaveValue(/2026-11-18 · Spontanansökan · Verksamhetsutvecklare/);
    await expect(
      report(page).getByLabel("Textunderlag", { exact: true }),
    ).toHaveValue(/Sökta jobb: 3/);
    const downloaded = page.waitForEvent("download");
    await report(page)
      .getByRole("button", { name: "Ladda ner CSV", exact: true })
      .click();
    const file = await downloaded;
    expect(await readFile((await file.path())!, "utf8")).toContain(
      '"2026-11-18";"Spontanansökan";"Verksamhetsutvecklare";"Nya Föreningen";"Stockholm";""',
    );
    await expect
      .poll(() => f.documents.get(userA)!.data.applications!.length)
      .toBe(data.applications!.length + 1);
    await page.reload();
    await navigateTo(page, "Jobb");
    await expect(entry).toBeVisible();
    await page.screenshot({
      path: `test-results/spontaneous-report-${width}.png`,
    });
    if (width === 390) await page.setViewportSize({ width: 320, height: 850 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    expect(f.documents.get(userA)!.data.applications!.at(-1)).toMatchObject({
      applicationType: "spontaneous",
      status: "sent",
      appliedOn: "2026-11-18",
      nextAction: "",
      followUpDate: "",
    });
    expect(f.documents.get(userA)!.data.weeks).toEqual(data.weeks);
    expect(f.documents.get(userA)!.data.careerActions).toEqual(
      data.careerActions,
    );
    expect(f.writes).toHaveLength(1);
    expect(externalReads()).toBe(0);
    expect(f.errors).toEqual([]);
  });

  test(`registrering direkt från rapporten väljer skickatmånaden och hindrar dubbla poster ${width}`, async ({
    page,
  }) => {
    const { data, f } = await setup(page, width);
    await page
      .getByRole("button", { name: "Rapportunderlag", exact: true })
      .click();
    await report(page)
      .getByRole("button", { name: "Registrera spontanansökan", exact: true })
      .click();
    await form(page)
      .getByLabel("Arbetsgivare", { exact: true })
      .fill("Inte sparad");
    await form(page)
      .getByRole("button", { name: "Avbryt", exact: true })
      .click();
    expect(f.writes).toHaveLength(0);
    await report(page)
      .getByRole("button", { name: "Registrera spontanansökan", exact: true })
      .click();
    await fill(page, "2026-12-01");
    await form(page)
      .getByRole("button", { name: "Spara spontanansökan", exact: true })
      .click();
    await expect(
      report(page).getByLabel("Rapportmånad", { exact: true }),
    ).toHaveValue("2026-12");
    const entry = report(page).getByRole("article", {
      name: "2026-12-01 · Verksamhetsutvecklare · Nya Föreningen",
      exact: true,
    });
    await expect(entry).toBeVisible();
    await report(page)
      .getByRole("button", { name: "Registrera spontanansökan", exact: true })
      .click();
    await fill(page, "2026-12-01");
    await form(page)
      .getByRole("button", { name: "Spara spontanansökan", exact: true })
      .click();
    await expect(form(page).getByRole("alert")).toContainText(
      "redan registrerad",
    );
    await form(page)
      .getByRole("button", { name: "Avbryt", exact: true })
      .click();
    await report(page)
      .getByRole("button", { name: "Föregående rapportmånad", exact: true })
      .click();
    await expect(entry).toHaveCount(0);
    await report(page)
      .getByRole("button", { name: "Nästa rapportmånad", exact: true })
      .click();
    await expect(entry).toBeVisible();
    await expect
      .poll(() => f.documents.get(userA)!.data.applications!.length)
      .toBe(data.applications!.length + 1);
    expect(f.writes).toHaveLength(1);
    expect(f.documents.get(userA)!.data.weeks).toEqual(data.weeks);
    expect(f.errors).toEqual([]);
  });
}
