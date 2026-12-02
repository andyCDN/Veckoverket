import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { mock, row, login, logout, userA, userB } from "./helpers";
import { navigateTo } from "../e2e/navigation";
import { activityReportFixture } from "../src/test/fixtures/activity-report";

const reportRegion = (page: Page) =>
  page.getByRole("region", {
    name: "Rapportunderlag till Arbetsförmedlingen",
    exact: true,
  });
async function setup(page: Page, width = 1440, data = activityReportFixture()) {
  await page.setViewportSize({ width, height: 1000 });
  const f = await mock(page, row(data));
  await page.clock.setFixedTime(new Date("2026-12-02T10:00:00Z"));
  await page.goto("./");
  await login(page);
  await navigateTo(page, "Jobb");
  await page
    .getByRole("button", { name: "Rapportunderlag", exact: true })
    .click();
  await expect(reportRegion(page)).toBeVisible();
  return { f, data, report: reportRegion(page) };
}

for (const width of [1440, 390]) {
  test(`månadsunderlag ger korrekt överblick, kan väljas och laddas ner ${width}`, async ({
    page,
  }) => {
    const { f, data, report } = await setup(page, width);
    await expect(
      report.getByLabel("Rapportmånad", { exact: true }),
    ).toHaveValue("2026-11");
    await expect(report).toContainText("Rapporteras 1–14 december 2026");
    await expect(
      report
        .getByRole("region", { name: "Sökta jobb", exact: true })
        .getByRole("article"),
    ).toHaveCount(2);
    await expect(
      report
        .getByRole("region", { name: "Genomförda intervjuer", exact: true })
        .getByRole("article"),
    ).toHaveCount(1);
    await expect(
      report
        .getByRole("region", {
          name: "Övriga aktiviteter att granska",
          exact: true,
        })
        .getByRole("article"),
    ).toHaveCount(4);
    await expect(report).toContainText("3 aktiviteter valda till underlaget");
    expect(f.writes).toHaveLength(0);
    await page.screenshot({
      path: `test-results/activity-report-${width}.png`,
    });
    await report
      .getByRole("checkbox", { name: /^Ta med Kurs i projektledning/ })
      .check();
    await expect(report).toContainText("4 aktiviteter valda till underlaget");
    await report
      .getByRole("button", { name: "Visa text att kopiera", exact: true })
      .click();
    const text = report.getByLabel("Textunderlag", { exact: true });
    await expect(text).toHaveValue(/Sökta jobb: 2/);
    await expect(text).toHaveValue(/Genomförda intervjuer: 1/);
    await expect(text).toHaveValue(/Kurs i projektledning/);
    expect(await text.inputValue()).not.toMatch(
      /PRIVAT|Privat utfall|Hemlig möteslänk|Privat träning/,
    );
    const download = page.waitForEvent("download");
    await report
      .getByRole("button", { name: "Ladda ner CSV", exact: true })
      .click();
    const file = await download;
    expect(file.suggestedFilename()).toBe(
      "veckoverket-aktivitetsunderlag-2026-11.csv",
    );
    const csv = await readFile((await file.path())!, "utf8");
    expect(csv).toContain("Kurs i projektledning");
    expect(csv).toContain('"2026-11-30"');
    expect(csv).not.toMatch(/PRIVAT|Privat träning|2026-12-10/);
    await expect(
      report.getByRole("link", {
        name: "Öppna Arbetsförmedlingen",
        exact: true,
      }),
    ).toHaveAttribute(
      "href",
      "https://arbetsformedlingen.se/aktivitetsrapportering",
    );
    await report
      .getByRole("button", { name: "Föregående rapportmånad", exact: true })
      .click();
    await expect(
      report.getByLabel("Rapportmånad", { exact: true }),
    ).toHaveValue("2026-10");
    await expect(
      report
        .getByRole("region", { name: "Sökta jobb", exact: true })
        .getByRole("article"),
    ).toHaveCount(1);
    await report
      .getByRole("button", { name: "Nästa rapportmånad", exact: true })
      .click();
    await expect(
      report.getByRole("checkbox", { name: /^Ta med Kurs i projektledning/ }),
    ).toBeChecked();
    await page.reload();
    await navigateTo(page, "Jobb");
    await expect(reportRegion(page)).toBeVisible();
    await expect(
      reportRegion(page).getByLabel("Rapportmånad", { exact: true }),
    ).toHaveValue("2026-11");
    await expect(
      reportRegion(page).getByRole("checkbox", {
        name: /^Ta med Kurs i projektledning/,
      }),
    ).toBeChecked();
    expect(f.documents.get(userA)!.data.applications).toEqual(
      data.applications,
    );
    expect(f.documents.get(userA)!.data.weeks).toEqual(data.weeks);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    expect(f.errors).toEqual([]);
  });
}

test("saknat ansökningsdatum kan kompletteras utan att ändra status eller skapa kalenderpass", async ({
  page,
}) => {
  const { f, data, report } = await setup(page, 390);
  await report
    .getByText("Komplettera ansökningsdatum (1)", { exact: true })
    .click();
  await report
    .getByRole("button", {
      name: "Ange datum och ort för Strateg · Arbetsgivare unknown",
      exact: true,
    })
    .click();
  const dialog = page.getByRole("dialog", {
    name: "Ansökningsdatum och ort",
    exact: true,
  });
  await expect(
    dialog.getByLabel("Ansökan skickad", { exact: true }),
  ).toHaveValue("");
  await dialog
    .getByLabel("Ansökan skickad", { exact: true })
    .fill("2026-11-18");
  await dialog.getByLabel("Arbetsort", { exact: true }).fill("Distans");
  await dialog
    .getByRole("button", { name: "Spara rapportuppgifter", exact: true })
    .click();
  await expect(dialog).toHaveCount(0);
  await expect(
    report
      .getByRole("region", { name: "Sökta jobb", exact: true })
      .getByRole("article"),
  ).toHaveCount(3);
  await expect(
    report.getByText("Komplettera ansökningsdatum (1)", { exact: true }),
  ).toHaveCount(0);
  await expect
    .poll(
      () =>
        f.documents
          .get(userA)!
          .data.applications!.find((app) => app.id === "unknown")?.appliedOn,
    )
    .toBe("2026-11-18");
  expect(
    f.documents
      .get(userA)!
      .data.applications!.find((app) => app.id === "unknown"),
  ).toMatchObject({ status: "sent", location: "Distans", nextAction: "" });
  expect(f.documents.get(userA)!.data.weeks).toEqual(data.weeks);
  expect(f.documents.get(userA)!.data.contacts).toEqual(data.contacts);
  expect(f.documents.get(userA)!.data.careerActions).toEqual(
    data.careerActions,
  );
  expect(f.errors).toEqual([]);
});

test("kopiering fungerar och erbjuder markerbar text om urklipp är blockerat", async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (value: string) => {
          (window as any).__activityCopied = value;
        },
      },
    }),
  );
  const { f, report } = await setup(page);
  await report
    .getByRole("button", { name: "Kopiera underlag", exact: true })
    .click();
  await expect(report.getByRole("status")).toHaveText(
    "Underlaget är kopierat.",
  );
  expect(await page.evaluate(() => (window as any).__activityCopied)).toContain(
    "Sökta jobb: 2",
  );
  await page.evaluate(() =>
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async () => {
          throw new Error("Blocked");
        },
      },
    }),
  );
  await report
    .getByRole("button", { name: "Kopiera underlag", exact: true })
    .click();
  await expect(report.getByLabel("Textunderlag", { exact: true })).toHaveValue(
    /Sökta jobb: 2/,
  );
  await expect(report.getByRole("status")).toHaveText(
    "Markera och kopiera texten nedan.",
  );
  expect(f.writes).toHaveLength(0);
  expect(f.errors).toEqual([]);
});

test("rapportval och rapportmånad hålls isär mellan konton", async ({
  page,
}) => {
  const { f, report } = await setup(page);
  const empty = activityReportFixture();
  empty.applications = [];
  empty.contacts = [];
  empty.careerActions = [];
  empty.weeks = {
    "2026-11-30": { week: "2026-11-30", generatedAt: "", activities: [] },
  };
  f.documents.set(userB, row(empty));
  await report
    .getByRole("checkbox", { name: /^Ta med Kurs i projektledning/ })
    .check();
  await expect
    .poll(
      () =>
        f.documents.get(userA)!.data.jobSearch?.activityReportChoices?.[
          "activity:learning:2026-11-12"
        ],
    )
    .toBe(true);
  await report
    .getByRole("button", { name: "Föregående rapportmånad", exact: true })
    .click();
  await logout(page);
  await login(page, "b@example.test");
  await navigateTo(page, "Jobb");
  await page
    .getByRole("button", { name: "Rapportunderlag", exact: true })
    .click();
  const second = reportRegion(page);
  await expect(second.getByLabel("Rapportmånad", { exact: true })).toHaveValue(
    "2026-11",
  );
  await expect(second.getByRole("article")).toHaveCount(0);
  await expect(
    second.getByRole("button", { name: "Kopiera underlag", exact: true }),
  ).toBeDisabled();
  await expect(
    second.getByRole("button", { name: "Ladda ner CSV", exact: true }),
  ).toBeDisabled();
  await second
    .getByRole("button", { name: "Nästa rapportmånad", exact: true })
    .click();
  await expect(
    second.getByRole("button", { name: "Nästa rapportmånad", exact: true }),
  ).toBeDisabled();
  expect(
    f.documents.get(userB)!.data.jobSearch?.activityReportChoices,
  ).toBeUndefined();
  expect(f.errors).toEqual([]);
});
