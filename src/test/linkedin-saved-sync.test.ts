import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { fetchSavedLinkedInJobs } from "../../supabase/functions/_shared/linkedin-saved-snapshot";
import {
  nextJobNavigation,
  readJobNavigation,
} from "../lib/use-job-navigation";

const a = "11111111-1111-4111-8111-111111111111";
const b = "22222222-2222-4222-8222-222222222222";
const link = "https://www.linkedin.com/jobs/view/123456/";
const exportRow = {
  "Job Posting URL":
    "https://se.linkedin.com/jobs/view/utredare-123456/?trk=test",
  "Job Title": "Utredare",
  "Company Name": "Föreningen",
  "Date Saved": "2026-12-09",
};
const saved = {
  job_url: link,
  role: "Utredare",
  organization: "Föreningen",
  saved_on: "2026-12-09",
};
const next = "/rest/memberSnapshotData?q=criteria&domain=SAVED_JOBS&start=1";
const snapshot = (rows: object[], href?: string) =>
  Response.json({
    elements: [{ snapshotDomain: "SAVED_JOBS", snapshotData: rows }],
    paging: { total: 1, links: href ? [{ rel: "next", href }] : [] },
  });

it("hämtar bara sparade jobb med rätt API-version, följer nästa sida och tar bort dubbletter", async () => {
  const request = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(snapshot([exportRow], next))
    .mockResolvedValueOnce(
      snapshot([
        { ...exportRow, "Job Posting URL": link },
        {
          ...exportRow,
          "Job Posting URL": "https://www.linkedin.com/jobs/view/999/",
        },
      ]),
    );
  expect(await fetchSavedLinkedInJobs("test-secret", request)).toEqual([
    saved,
    { ...saved, job_url: "https://www.linkedin.com/jobs/view/999/" },
  ]);
  for (const [url, options] of request.mock.calls) {
    expect(new URL(String(url)).searchParams.get("domain")).toBe("SAVED_JOBS");
    expect(options?.headers).toMatchObject({
      "Linkedin-Version": "202312",
      Authorization: "Bearer test-secret",
    });
    expect(options?.redirect).toBe("error");
  }
});

it("skickar aldrig behörighet till en annan värd eller domän vid sidindelning", async () => {
  for (const target of [
    `https://example.com${next}`,
    next.replace("SAVED_JOBS", "PROFILE"),
  ]) {
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(snapshot([exportRow], target));
    await expect(
      fetchSavedLinkedInJobs("test-secret", request),
    ).rejects.toMatchObject({ code: "format" });
    expect(request).toHaveBeenCalledTimes(1);
  }
});

it("skiljer tomt resultat från fel och avbryter om en sida inte går att läsa", async () => {
  await expect(
    fetchSavedLinkedInJobs(
      "test",
      vi.fn<typeof fetch>().mockResolvedValue(snapshot([])),
    ),
  ).resolves.toEqual([]);
  await expect(
    fetchSavedLinkedInJobs(
      "test",
      vi
        .fn<typeof fetch>()
        .mockResolvedValue(
          Response.json(
            { message: "No data found for this memberId" },
            { status: 404 },
          ),
        ),
    ),
  ).resolves.toEqual([]);
  await expect(
    fetchSavedLinkedInJobs(
      "test",
      vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(snapshot([exportRow], next))
        .mockResolvedValueOnce(new Response("", { status: 401 })),
    ),
  ).rejects.toMatchObject({ code: "authorization" });
  await expect(
    fetchSavedLinkedInJobs(
      "test",
      vi
        .fn<typeof fetch>()
        .mockResolvedValue(snapshot([{ Unexpected: "data" }])),
    ),
  ).rejects.toMatchObject({ code: "format" });
});

it("behåller Inkorgen som återväg från en ansökan", () => {
  const nav = readJobNavigation(
    JSON.stringify({
      tab: "inbox",
      lane: "todo",
      query: "",
      detailId: null,
      lastId: null,
      scrolls: {},
    }),
  );
  expect(nav?.tab).toBe("inbox");
  expect(nextJobNavigation(nav!, { detailId: "test-job" }).returnTo).toBe(
    "inbox",
  );
});

let db: PGlite;
beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create table auth.users(id uuid primary key);
    insert into auth.users values ('${a}'), ('${b}');
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    grant usage on schema auth, public to anon, authenticated, service_role;
    grant execute on function auth.uid() to anon, authenticated;
  `);
  await db.exec(
    await readFile(
      new URL(
        "../../supabase/migrations/202612090001_linkedin_saved_inbox.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
}, 30000);
afterAll(async () => {
  await db?.close();
});

async function ingest(user: string, rows: object[]) {
  return (
    await db.query(
      "select public.ingest_linkedin_saved_jobs($1, $2::jsonb) as added",
      [user, JSON.stringify(rows)],
    )
  ).rows;
}
it("skapar privata kort atomiskt, utan att senare importer duplicerar, raderar eller återställer dem", async () => {
  await db.exec("set role service_role");
  expect(await ingest(a, [saved, saved])).toEqual([{ added: 1 }]);
  expect(await ingest(b, [saved])).toEqual([{ added: 1 }]);
  expect(await ingest(a, [])).toEqual([{ added: 0 }]);
  await db.exec(
    `reset role; set request.jwt.claim.sub = '${a}'; set role authenticated;`,
  );
  expect(
    (
      await db.query(
        "select user_id, dismissed_at from public.linkedin_saved_inbox",
      )
    ).rows,
  ).toEqual([{ user_id: a, dismissed_at: null }]);
  expect(
    (await db.query("select user_id from public.linkedin_saved_sync_state"))
      .rows,
  ).toEqual([{ user_id: a }]);
  await expect(ingest(a, [saved])).rejects.toMatchObject({ code: "42501" });
  await expect(
    db.query("update public.linkedin_saved_inbox set role='annat'"),
  ).rejects.toMatchObject({ code: "42501" });
  expect(
    (
      await db.query(
        "update public.linkedin_saved_inbox set dismissed_at=now() where user_id=$1 returning user_id",
        [b],
      )
    ).rows,
  ).toEqual([]);
  expect(
    (
      await db.query(
        "update public.linkedin_saved_inbox set dismissed_at=now() returning user_id",
      )
    ).rows,
  ).toEqual([{ user_id: a }]);
  await db.exec("reset role; set role service_role");
  expect(await ingest(a, [saved])).toEqual([{ added: 0 }]);
  await expect(
    ingest(a, [{ ...saved, job_url: "https://example.com" }]),
  ).rejects.toMatchObject({ code: "23514" });
  await db.exec(
    `reset role; set request.jwt.claim.sub = '${a}'; set role authenticated;`,
  );
  expect(
    (
      await db.query(
        "select job_url from public.linkedin_saved_inbox where dismissed_at is null",
      )
    ).rows,
  ).toEqual([]);
  await db.exec("reset role; set role anon");
  await expect(
    db.query("select * from public.linkedin_saved_inbox"),
  ).rejects.toMatchObject({ code: "42501" });
  await db.exec("reset role");
});
