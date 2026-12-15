import { test, expect } from "@playwright/test";
import { mock, row, login, userA } from "./helpers";
import { navigateTo } from "../e2e/navigation";
import { jobWorkspaceFixture } from "../src/test/fixtures/job-workspace";
import { reviewJobFixture, reviewText } from "../src/test/fixtures/job-review";

for (const width of [1440, 390]) {
  test(`sållning visar ett jobb, sparar rangordning och kan ångra bortval ${width}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 1000 });
    const data = jobWorkspaceFixture();
    data.applications![0].role = "Politiskt sakkunnig";
    const f = await mock(page, row(data));
    await page.clock.setFixedTime(new Date("2026-11-26T08:00:00Z"));
    const jobs = [
      ...Array.from({ length: 10 }, (_, i) =>
        reviewJobFixture({
          organization: `Förbund ${i + 1}`,
          url: `https://example.org/policy/${i + 1}`,
        }),
      ),
      reviewJobFixture({
        role: "Utredare",
        organization: "Fysikmyndigheten",
        url: "https://example.org/physics",
        text: reviewText.replace(
          "Du har relevant högskoleutbildning inom statsvetenskap eller motsvarande.",
          "Masterexamen inom fysik krävs.",
        ),
      }),
      reviewJobFixture({
        role: "Forskningsingenjör i kvantsäker kommunikation",
        url: "https://example.org/research",
      }),
      reviewJobFixture({
        role: "Projektledare",
        url: "https://example.org/incomplete",
        text: "",
      }),
      reviewJobFixture({
        organization: "Göteborgsförbundet",
        location: "Göteborg",
        url: "https://example.org/gothenburg",
      }),
    ];
    await page.route("**/jobbspaning.json*", (route) =>
      route.fulfill({ json: { jobs, updatedAt: "2026-11-26T08:00:00Z" } }),
    );
    await page.goto("./");
    await login(page);
    await navigateTo(page, "Jobb");
    await page
      .getByRole("button", { name: /^Sålla(?: \(|$)/ })
      .click();
    let watch = page.getByRole("region", { name: "Jobbspaning", exact: true });
    await expect(watch.getByRole("article")).toHaveCount(1);
    const first = watch.getByRole("article").first();
    await expect(first).toContainText("Därför lyfts jobbet fram");
    await first.getByText("Visa krav och detaljer", {exact: true}).click();
    await first.getByText("Utvalda krav ur annonsen", {exact: true}).click();
    await expect(first).toContainText("Meriterande");
    expect(f.writes).toHaveLength(0);
    const firstName = await first.getAttribute("aria-label");
    await first.getByRole("button", {name: "Intressant", exact: true}).click();
    await expect(watch.getByRole("article")).toHaveCount(1);
    await expect(watch.getByRole("article")).not.toHaveAttribute("aria-label", firstName!);
    const secondName = await watch.getByRole("article").getAttribute("aria-label");
    await watch.getByRole("article").getByRole("button", {name: "Intressant", exact: true}).click();
    await page.getByRole("navigation", { name: "Navigering i jobbvyn", exact: true }).getByRole("button", {name: /^Välj \(/}).click();
    await expect(watch.getByRole("article")).toHaveCount(2);
    await watch.getByRole("article").nth(1).getByRole("button", {name: /^Flytta upp/}).click();
    await expect(watch.getByRole("article").first()).toHaveAttribute("aria-label", secondName!);
    await page.reload();
    await navigateTo(page, "Jobb");
    await expect(watch.getByRole("article").first()).toHaveAttribute("aria-label", secondName!);
    await page.getByRole("navigation", { name: "Navigering i jobbvyn", exact: true }).getByRole("button", {name: /^Sålla(?: \(|$)/}).click();
    await watch.getByRole("button", {name: /^Bortsorterade/}).click();
    await expect(watch.getByRole("article")).toHaveCount(1);
    await expect(watch.getByRole("article")).toContainText("Automatiskt bortsorterat");
    await watch.getByRole("button", {name: "Till sållningen", exact: true}).click();
    const card = watch.getByRole("article");
    const dismissedName = await card.getAttribute("aria-label");
    await card.getByRole("button", {name: "Ointressant", exact: true}).click();
    await expect(card).not.toHaveAttribute("aria-label", dismissedName!);
    await watch.getByRole("button", {name: "Ångra bortval", exact: true}).click();
    await expect(card).toHaveAttribute("aria-label", dismissedName!);
    expect(f.documents.get(userA)!.data.weeks).toEqual(data.weeks);
    expect(f.documents.get(userA)!.data.applications).toEqual(
      data.applications,
    );
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    expect(f.errors).toEqual([]);
  });
}

test("manuellt vald återkomstdag tar tillbaka ett bortsorterat jobb för bedömning", async ({
  page,
}) => {
  const data = jobWorkspaceFixture();
  const job = reviewJobFixture({
    role: "Forskningsingenjör",
    url: "https://example.org/returning",
  });
  data.jobSearch = {
    decisions: [
      {
        url: job.url,
        additionalUrls: [],
        role: job.role,
        organization: job.organization,
        deadline: job.deadline,
        kind: "later",
        revisitOn: "2026-11-26",
        decidedAt: "2026-11-25T08:00:00Z",
      },
    ],
  };
  const f = await mock(page, row(data));
  await page.clock.setFixedTime(new Date("2026-11-26T08:00:00Z"));
  await page.route("**/jobbspaning.json*", (route) =>
    route.fulfill({ json: { jobs: [job], updatedAt: "2026-11-26T08:00:00Z" } }),
  );
  await page.goto("./");
  await login(page);
  await navigateTo(page, "Jobb");
  await page.getByRole("button", { name: /^Sålla(?: \(|$)/ }).click();
  const watch = page.getByRole("region", { name: "Jobbspaning", exact: true });
  await expect(
    watch.getByRole("article", {
      name: `${job.role} · ${job.organization}`,
      exact: true,
    }),
  ).toBeVisible();
  await expect(watch).toContainText("dags att bedöma igen");
  await expect(
    watch.getByRole("button", { name: /^Bortsorterade/ }),
  ).toHaveCount(0);
  expect(f.writes).toHaveLength(0);
  expect(f.documents.get(userA)!.data.applications).toEqual(data.applications);
  expect(f.errors).toEqual([]);
});

for (const width of [1440, 390]) {
  test(`enbart bortsorterade jobb kan granskas och tas vidare manuellt ${width}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 1000 });
    const data = jobWorkspaceFixture();
    const job = reviewJobFixture({
      role: "Forskningsingenjör",
      url: "https://example.org/manual-choice",
    });
    const f = await mock(page, row(data));
    await page.clock.setFixedTime(new Date("2026-11-26T08:00:00Z"));
    await page.route("**/jobbspaning.json*", (route) =>
      route.fulfill({
        json: { jobs: [job], updatedAt: "2026-11-26T08:00:00Z" },
      }),
    );
    await page.goto("./");
    await login(page);
    await navigateTo(page, "Jobb");
    await page
      .getByRole("button", { name: /^Sålla(?: \(|$)/ })
      .click();
    const watch = page.getByRole("region", {
      name: "Jobbspaning",
      exact: true,
    });
    await expect(watch).toContainText("Inga fler jobb i kön");
    await expect(watch.getByRole("article")).toHaveCount(0);
    await expect(watch.getByRole("article")).toHaveCount(0);
    await watch.getByRole("button", { name: /^Bortsorterade \(1\)/ }).click();
    const card = watch.getByRole("article", {
      name: `${job.role} · ${job.organization}`,
      exact: true,
    });
    await expect(card).toContainText("Automatiskt bortsorterat");
    await expect(
      card.getByRole("link", { name: "Öppna annons", exact: true }),
    ).toHaveAttribute("href", job.url);
    expect(f.writes).toHaveLength(0);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await card.getByRole("button", { name: "Intressant", exact: true }).click();
    await page.getByRole("navigation", { name: "Navigering i jobbvyn", exact: true }).getByRole("button", { name: /^Välj \(/ }).click();
    await card.getByRole("button", { name: "Påbörja ansökan", exact: true }).click();
    await expect(
      page.getByRole("region", { name: "Ansökans detaljer", exact: true }),
    ).toContainText(job.role);
    await expect
      .poll(() => f.documents.get(userA)!.data.applications?.length)
      .toBe(data.applications!.length + 1);
    expect(
      f.documents.get(userA)!.data.applications!.at(-1)?.advertisement?.url,
    ).toBe(job.url);
    expect(f.documents.get(userA)!.data.weeks).toEqual(data.weeks);
    expect(f.documents.get(userA)!.data.dismissedJobUrls).toEqual(
      data.dismissedJobUrls,
    );
    expect(f.errors).toEqual([]);
  });
}
