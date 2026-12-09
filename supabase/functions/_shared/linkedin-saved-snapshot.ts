import { linkedInJobUrl } from "./linkedin-job-url.ts";

export type SavedLinkedInJob = {
  job_url: string;
  role: string;
  organization: string;
  saved_on: string;
};

const endpoint = "https://api.linkedin.com/rest/memberSnapshotData";
const domain = "SAVED_JOBS";
const record = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

function savedJob(value: unknown): SavedLinkedInJob | null {
  const fields = record(value);
  if (!fields) return null;
  const keys = new Map(
    Object.entries(fields).map(([k, v]) => [
      k.toLowerCase().replace(/[^a-z0-9]/g, ""),
      v,
    ]),
  );
  const read = (...names: string[]) => {
    for (const name of names) {
      const field = keys.get(name);
      if (typeof field === "string" && field.trim()) return field.trim();
    }
    return "";
  };
  const id = read("jobpostingid", "jobid");
  let jobUrl = linkedInJobUrl(
    read(
      "joburl",
      "jobpostingurl",
      "joblink",
      "linkedinjoburl",
      "linkedinjobpostingurl",
      "url",
    ),
  );
  if (!jobUrl && /^\d{1,20}$/.test(id))
    jobUrl = `https://www.linkedin.com/jobs/view/${id}/`;
  if (!jobUrl) return null;
  return {
    job_url: jobUrl,
    role: read("jobtitle", "title").slice(0, 200),
    organization: read("companyname", "company", "organization").slice(0, 200),
    saved_on: read("datesaved", "saveddate", "date", "savedon").slice(0, 80),
  };
}

export class SnapshotError extends Error {
  constructor(public readonly code: "authorization" | "source" | "format") {
    super(code);
  }
}

export async function fetchSavedLinkedInJobs(token: string, request = fetch) {
  const jobs = new Map<string, SavedLinkedInJob>();
  const seen = new Set<string>();
  let url = new URL(endpoint);
  url.search = new URLSearchParams({
    q: "criteria",
    domain,
    count: "100",
  }).toString();
  const signal = AbortSignal.timeout(45000);
  for (let page = 0; page < 60; page++) {
    if (seen.has(url.href)) throw new SnapshotError("format");
    seen.add(url.href);
    const response = await request(url, {
      headers: {
        Authorization: `Bearer ${token}`,
        "Linkedin-Version": "202312",
      },
      redirect: "error",
      signal,
    });
    if (response.status === 401 || response.status === 403)
      throw new SnapshotError("authorization");
    if (!response.ok) {
      if (response.status === 404) {
        const error = record(await response.json().catch(() => null));
        if (
          typeof error?.message === "string" &&
          /no data found for this memberId/i.test(error.message)
        )
          return [...jobs.values()];
      }
      throw new SnapshotError("source");
    }
    const body = record(await response.json());
    const elements = body?.elements;
    if (!Array.isArray(elements) || elements.length > 1)
      throw new SnapshotError("format");
    for (const element of elements) {
      const snapshot = record(element);
      if (
        snapshot?.snapshotDomain !== domain ||
        !Array.isArray(snapshot.snapshotData)
      )
        throw new SnapshotError("format");
      for (const value of snapshot.snapshotData) {
        const job = savedJob(value);
        if (!job) throw new SnapshotError("format");
        jobs.set(job.job_url, job);
      }
    }
    const links = record(body?.paging)?.links;
    const next = Array.isArray(links)
      ? links.map(record).find((link) => link?.rel === "next")?.href
      : undefined;
    if (next === undefined) return [...jobs.values()];
    if (typeof next !== "string") throw new SnapshotError("format");
    url = new URL(next, endpoint);
    const fixed = new URL(endpoint);
    if (
      url.origin !== fixed.origin ||
      url.pathname !== fixed.pathname ||
      url.username ||
      url.password ||
      url.searchParams.get("domain") !== domain ||
      url.searchParams.get("q") !== "criteria"
    )
      throw new SnapshotError("format");
  }
  throw new SnapshotError("format");
}
