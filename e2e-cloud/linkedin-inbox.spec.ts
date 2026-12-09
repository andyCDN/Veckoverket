import { expect, test } from "@playwright/test";
import { navigateTo } from "../e2e/navigation";
import { login, mock, userA } from "./helpers";

test("sparade LinkedIn-jobb granskas i Inkorgen utan att automatiskt bli ansökningar", async ({
  page,
}) => {
  const mockWorkspace = await mock(page);
  const api = "http://127.0.0.1:54321";
  const jobs = [
    {
      role: "Policyutredare",
      organization: "Föreningen",
      job_url: "https://www.linkedin.com/jobs/view/123456/",
      saved_on: "2026-12-09",
    },
    {
      role: "Samhällsstrateg",
      organization: "Förbundet",
      job_url: "https://www.linkedin.com/jobs/view/234567/",
      saved_on: "",
    },
  ];
  let hidden = false;
  await page.route(
    /127\.0\.0\.1:54321\/rest\/v1\/linkedin_saved_/,
    async (route) => {
      const headers = {
        "access-control-allow-origin": "*",
        "access-control-allow-headers": "*",
        "access-control-allow-methods": "GET,PATCH,OPTIONS",
      };
      if (route.request().method() === "OPTIONS") {
        await route.fulfill({ status: 204, headers });
        return;
      }
      const url = new URL(route.request().url());
      expect(url.searchParams.get("user_id")).toBe(`eq.${userA}`);
      const status = url.pathname.endsWith("_state");
      if (route.request().method() === "PATCH") {
        expect(url.searchParams.get("job_url")).toBe(`eq.${jobs[1].job_url}`);
        expect(route.request().postDataJSON().dismissed_at).toBeTruthy();
        hidden = true;
        await route.fulfill({ json: { job_url: jobs[1].job_url }, headers });
        return;
      }
      await route.fulfill({
        json: status
          ? [{ status: "ok", last_success_at: "2026-12-09T08:17:00Z" }]
          : hidden
            ? jobs.slice(0, 1)
            : jobs,
        headers,
      });
    },
  );
  await page.route(`${api}/functions/v1/linkedin-job`, (route) =>
    route.fulfill({
      json: {
        details: {
          role: "Policyutredare",
          organization: "Föreningen",
          description: "Ta fram policyunderlag.",
        },
      },
      headers: {
        "access-control-allow-origin": "*",
        "access-control-allow-headers": "*",
      },
    }),
  );
  await page.goto("./");
  await login(page);
  await navigateTo(page, "Jobb");
  await page.getByRole("button", { name: "Inkorg", exact: true }).click();
  const inbox = page.getByRole("region", { name: "Inkorgen" });
  await expect(inbox.getByText("Policyutredare")).toBeVisible();
  await expect(inbox.getByText(/Senast synkad/)).toBeVisible();
  expect(mockWorkspace.writes).toHaveLength(0);

  await inbox
    .getByRole("listitem")
    .filter({ hasText: "Samhällsstrateg" })
    .getByRole("button", { name: "Dölj" })
    .click();
  await expect(inbox.getByText("Samhällsstrateg")).not.toBeVisible();
  await inbox.getByRole("button", { name: "Uppdatera inkorgen" }).click();
  await expect(inbox.getByText("Policyutredare")).toBeVisible();
  await expect(inbox.getByText("Samhällsstrateg")).not.toBeVisible();
  expect(mockWorkspace.writes).toHaveLength(0);

  await inbox.getByRole("button", { name: "Granska jobb" }).click();
  const dialog = page.getByRole("dialog", { name: "Lägg till jobb" });
  await expect(
    dialog.getByRole("button", { name: "Spara jobb" }),
  ).toBeVisible();
  expect(mockWorkspace.writes).toHaveLength(0);
  await dialog.getByRole("button", { name: "Spara jobb" }).click();
  await expect
    .poll(() =>
      mockWorkspace.writes
        .at(-1)
        ?.data.applications?.some((job) => job.role === "Policyutredare"),
    )
    .toBe(true);
  await page.getByRole("button", { name: "Till inkorgen" }).click();
  await expect(inbox.getByText("Inga nya LinkedIn-jobb")).toBeVisible();
});
