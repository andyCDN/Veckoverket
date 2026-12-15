import { documentUrl } from "./application-materials";
import { jobUrlKey } from "./job-ad-url";
import { sameJobTitle } from "./job-identity";
import { isLocalDate } from "./google-time";
import {
  JOB_WATCH_SOURCES,
  type JobWatchFeed,
  type JobWatchJob,
  type JobWatchSource,
} from "./job-watch-config";

export function validWatchJob(value: unknown): value is JobWatchJob {
  if (!value || typeof value !== "object") return false;
  const j = value as JobWatchJob;
  return (
    [j.role, j.organization, j.url, j.location, j.deadline, j.summary].every(
      (v) => typeof v === "string",
    ) &&
    !!j.role.trim() &&
    !!j.organization.trim() &&
    j.role.length <= 200 &&
    j.organization.length <= 200 &&
    j.url.length <= 2048 &&
    /^https:\/\//i.test(j.url) &&
    !!jobUrlKey(j.url) &&
    (j.sourceId === undefined ||
      JOB_WATCH_SOURCES.some((s) => s.id === j.sourceId)) &&
    (j.text === undefined ||
      (typeof j.text === "string" && j.text.length <= 60000)) &&
    (j.applicationUrl === undefined ||
      (typeof j.applicationUrl === "string" &&
        !!documentUrl(j.applicationUrl))) &&
    (j.additionalUrls === undefined ||
      (Array.isArray(j.additionalUrls) &&
        j.additionalUrls.length <= 20 &&
        j.additionalUrls.every(
          (u) => typeof u === "string" && !!jobUrlKey(u),
        ))) &&
    (!j.deadline || isLocalDate(j.deadline))
  );
}

const timestamp = (value: unknown): value is string =>
  typeof value === "string" && Number.isFinite(Date.parse(value));

export function parseJobWatchFeed(value: unknown): JobWatchFeed {
  if (
    !value ||
    typeof value !== "object" ||
    !Array.isArray((value as JobWatchFeed).jobs)
  )
    throw new Error("Ogiltig jobbspaning.");
  const feed = value as JobWatchFeed;
  return {
    updatedAt: timestamp(feed.updatedAt) ? feed.updatedAt : null,
    jobs: feed.jobs.filter(validWatchJob),
    sources: Array.isArray(feed.sources)
      ? feed.sources.filter(
          (s): s is JobWatchSource =>
            !!s &&
            JOB_WATCH_SOURCES.some((source) => source.id === s.id) &&
            timestamp(s.checkedAt) &&
            (s.lastSuccessfulAt === null || timestamp(s.lastSuccessfulAt)) &&
            ["ok", "error"].includes(s.status) &&
            Number.isInteger(s.count) &&
            s.count >= 0,
        )
      : [],
  };
}

export function watchJobUrls(job: JobWatchJob) {
  return [job.url, ...(job.additionalUrls ?? [])];
}

/** Ignore marketing parameters, never recruitment IDs. */
export function applicationLinkKey(raw?: string) {
  if (!raw) return undefined;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" || url.username || url.password || url.port)
      return undefined;
    url.hash = "";
    for (const key of [...url.searchParams.keys()]) {
      if (/^(?:utm_.+|fbclid|gclid|msclkid)$/i.test(key))
        url.searchParams.delete(key);
    }
    url.searchParams.sort();
    // Generic recruitment landing pages are not proof of a shared vacancy.
    if (!url.search && (url.pathname === "/" || !/\d|[0-9a-f]{8}-[0-9a-f]{4}-/i.test(url.pathname)))
      return undefined;
    return url.href.replace(/\/$/, "");
  } catch {
    return undefined;
  }
}

function sameRecruitment(a: JobWatchJob, b: JobWatchJob) {
  const x = applicationLinkKey(a.applicationUrl);
  const y = applicationLinkKey(b.applicationUrl);
  return Boolean(x && x === y && a.deadline && a.deadline === b.deadline &&
    sameJobTitle(a, b));
}

/** Coalesce public feed cards only. Private applications still require an explicit merge. */
export function uniqueWatchJobs(jobs: JobWatchJob[]) {
  const result: JobWatchJob[] = [];
  for (const job of jobs) {
    const urls = new Set(watchJobUrls(job).map(jobUrlKey));
    const index = result.findIndex(
      (saved) =>
        watchJobUrls(saved).some((url) => urls.has(jobUrlKey(url))) ||
        sameRecruitment(saved, job) ||
        (saved.sourceId !== job.sourceId &&
          !(applicationLinkKey(saved.applicationUrl) && applicationLinkKey(job.applicationUrl) && applicationLinkKey(saved.applicationUrl) !== applicationLinkKey(job.applicationUrl)) &&
          !!job.deadline &&
          saved.deadline === job.deadline &&
          sameJobTitle(saved, job)),
    );
    if (index < 0) {
      result.push({ ...job });
      continue;
    }
    const saved = result[index];
    result[index] = {
      ...saved,
      text: saved.text || job.text,
      applicationUrl: saved.applicationUrl || job.applicationUrl,
      sourceId: saved.sourceId || job.sourceId,
      additionalUrls: [
        ...new Set([...watchJobUrls(saved), ...watchJobUrls(job)]),
      ]
        .filter((url) => jobUrlKey(url) !== jobUrlKey(saved.url))
        .slice(0, 20),
    };
  }
  return result;
}
