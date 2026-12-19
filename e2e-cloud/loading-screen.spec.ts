import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { mock, login } from "./helpers";

test("RISO-laddning visas under hämtning, fungerar på små skärmar och lämnar över till planen", async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "standalone", { get: () => true }),
  );
  const f = await mock(page);
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(
    "http://127.0.0.1:54321/rest/v1/workspaces**",
    async (route) => {
      await pending;
      await route.fallback();
    },
  );
  try {
    await page.goto("./");
    await login(page);
    const screen = page.getByRole("main", { name: /veckoverket/i });
    await expect(screen).toBeVisible();
    await expect(screen.getByRole("status")).toHaveText("Hämtar molnplanen…");
    await expect(page.locator(".calendar-grid")).toHaveCount(0);
    for (const [width, height] of [
      [1440, 900],
      [390, 844],
      [320, 740],
      [844, 390],
    ]) {
      await page.setViewportSize({ width, height });
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await page.screenshot({
        path: `test-results/loading-riso-${width}.png`,
        fullPage: true,
      });
    }
    await page.emulateMedia({ reducedMotion: "reduce" });
    expect(
      await screen.evaluate(
        (element) => element.getAnimations({ subtree: true }).length,
      ),
    ).toBe(0);
    const scan = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    expect(
      scan.violations.map((v) => ({
        id: v.id,
        nodes: v.nodes.map((n) => n.failureSummary),
      })),
    ).toEqual([]);
    release();
    await expect(screen).not.toBeVisible();
    await expect(page.locator("[data-startup-state]")).toHaveCount(0);
    await expect(
      page.getByRole("region", { name: "Veckoöversikt", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("navigation", { name: "Huvudnavigation" }),
    ).toBeVisible();
    expect(f.errors).toEqual([]);
  } finally {
    release();
  }
});

test("splashscreenen tonar över den färdiga planen och lämnar inga klickblockerande lager", async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "standalone", { get: () => true }),
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const f = await mock(page);
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(
    "http://127.0.0.1:54321/rest/v1/workspaces**",
    async (route) => {
      await pending;
      await route.fallback();
    },
  );
  try {
    await page.goto("./");
    await login(page);
    const overlay = page.locator('[data-startup-state="loading"]');
    await expect(overlay).toBeVisible();
    await expect(overlay).toHaveCSS("opacity", "1");
    await page.evaluate(() => {
      const screen = document.querySelector<HTMLElement>(
        '[data-startup-state="loading"]',
      )!;
      const samples: {
        opacity: number;
        elapsed: number;
        ready: boolean;
        inert: boolean;
        pointerEvents: string;
        hidden: string | null;
      }[] = [];
      (window as any).__startupSamples = samples;
      const observer = new MutationObserver(() => {
        if (screen.dataset.startupState !== "leaving") return;
        observer.disconnect();
        const startedAt = performance.now();
        const sample = () => {
          if (!screen.isConnected) return;
          const css = getComputedStyle(screen);
          samples.push({
            opacity: Number(css.opacity),
            elapsed: performance.now() - startedAt,
            ready: Boolean(document.querySelector('[data-view="planner"]')),
            inert: screen.inert,
            pointerEvents: css.pointerEvents,
            hidden: screen.getAttribute("aria-hidden"),
          });
          requestAnimationFrame(sample);
        };
        sample();
      });
      observer.observe(screen, {
        attributes: true,
        attributeFilter: ["data-startup-state"],
      });
    });
    release();
    await expect(page.locator("[data-startup-state]")).toHaveCount(0);
    const samples = (await page.evaluate(
      () => (window as any).__startupSamples,
    )) as {
      opacity: number;
      elapsed: number;
      ready: boolean;
      inert: boolean;
      pointerEvents: string;
      hidden: string | null;
    }[];
    expect(
      samples.some((sample) => sample.opacity > 0 && sample.opacity < 1),
      JSON.stringify(samples),
    ).toBe(true);
    expect(samples[0].opacity).toBe(1);
    expect(samples.some(sample => sample.opacity < 0.25)).toBe(true);
    expect(samples.at(-1)!.elapsed).toBeGreaterThanOrEqual(1000);
    expect(
      samples.every(
        (sample) =>
          sample.ready &&
          sample.inert &&
          sample.pointerEvents === "none" &&
          sample.hidden === "true",
      ),
    ).toBe(true);
    await page
      .getByRole("navigation", { name: "Huvudnavigation" })
      .getByRole("button", { name: "Jobb", exact: true })
      .click();
    await expect(
      page.getByRole("region", { name: "Jobblista", exact: true }),
    ).toBeVisible();
    expect(f.errors).toEqual([]);
  } finally {
    release();
  }
});

test("hämtningsfel stannar kvar med fungerande återförsök tills planen kan visas", async ({
  page,
}) => {
  const f = await mock(page);
  f.failLoad = true;
  await page.goto("./");
  await login(page);
  const screen = page.locator('[data-startup-state="loading"]');
  await expect(screen.getByRole("status")).toHaveText(
    "Planen kunde inte hämtas.",
  );
  await expect(screen).toHaveCSS("opacity", "1");
  await expect(screen).not.toHaveAttribute("inert");
  f.failLoad = false;
  await screen
    .getByRole("button", { name: "Försök igen", exact: true })
    .click();
  await expect(page.locator("[data-startup-state]")).toHaveCount(0);
  await expect(
    page.getByRole("navigation", { name: "Huvudnavigation" }),
  ).toBeVisible();
  expect(f.errors).toEqual([]);
});
