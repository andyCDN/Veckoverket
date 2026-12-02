import type { AppData, JobApplication } from "./types";
import { addDays, today, uid } from "./date";
import { isLocalDate } from "./google-time";
import { documentUrl } from "./application-materials";
import { applicationAdvertisementUrls } from "./job-identity";
import { jobUrlKey } from "./job-ad-url";

export const ACTIVITY_REPORT_URL =
  "https://arbetsformedlingen.se/aktivitetsrapportering";
export type ReportRow = {
  key: string;
  kind: "job" | "interview" | "contact" | "learning" | "search";
  date: string;
  title: string;
  organization: string;
  location: string;
  source: string;
  url?: string;
  applicationId?: string;
  applicationType?: JobApplication["applicationType"];
  defaultIncluded: boolean;
  included: boolean;
};
export const REPORT_KIND_LABELS = {
  job: "Sökt jobb",
  interview: "Genomförd intervju",
  contact: "Kontakt / nätverk",
  learning: "Kompetensutveckling",
  search: "Jobbsökaraktivitet",
} as const;
export const reportActivityLabel = (row: ReportRow) =>
  row.applicationType === "spontaneous"
    ? "Spontanansökan"
    : REPORT_KIND_LABELS[row.kind];

export function reportMonthOffset(month: string, offset: number) {
  if (!/^\d{4}-(?:0[1-9]|1[0-2])$/u.test(month) || !isLocalDate(`${month}-01`))
    throw new Error("Välj en giltig rapportmånad.");
  const date = new Date(`${month}-01T12:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + offset);
  return date.toISOString().slice(0, 7);
}
export const previousReportMonth = (date = today()) =>
  reportMonthOffset(date.slice(0, 7), -1);
export function reportMonthLabel(month: string) {
  reportMonthOffset(month, 0);
  return new Intl.DateTimeFormat("sv-SE", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${month}-01T12:00:00Z`));
}

/** Registration, deadlines, invitations and rejections do not establish when a job was applied for. */
export function applicationSentDate(application: JobApplication) {
  if (application.appliedOn && isLocalDate(application.appliedOn))
    return application.appliedOn;
  return (application.history ?? [])
    .filter(
      (entry) =>
        entry.kind === "status" &&
        entry.status === "sent" &&
        isLocalDate(entry.date),
    )
    .map((entry) => entry.date)
    .sort()[0];
}

export function activityReport(data: AppData, month: string, asOf = today()) {
  reportMonthOffset(month, 0);
  if (!isLocalDate(asOf)) throw new Error("Dagens datum är ogiltigt.");
  const start = `${month}-01`;
  const nextMonth = reportMonthOffset(month, 1);
  const end = addDays(`${nextMonth}-01`, -1);
  const inPeriod = (date: string) =>
    isLocalDate(date) && date >= start && date <= end && date <= asOf;
  const rows: ReportRow[] = [];
  const add = (row: Omit<ReportRow, "included">) => {
    if (inPeriod(row.date))
      rows.push({
        ...row,
        included:
          data.jobSearch?.activityReportChoices?.[row.key] ??
          row.defaultIncluded,
      });
  };
  const applications = data.applications ?? [];
  const undated: JobApplication[] = [];
  const sentDates = new Map(
    applications.map((app) => [app.id, applicationSentDate(app)]),
  );
  const seenJobs = new Set<string>();
  const activities = Object.values(data.weeks).flatMap(
    (plan) => plan.activities,
  );
  const activityById = new Map(
    activities.map((activity) => [activity.id, activity]),
  );
  const interviewMeetings = new Set<string>();
  for (const app of applications) {
    const date = sentDates.get(app.id);
    if ((!date || date > asOf) && app.status !== "draft") undated.push(app);
    if (date && inPeriod(date)) {
      const urls = applicationAdvertisementUrls(app)
        .map(jobUrlKey)
        .filter(Boolean)
        .map((url) => {
          const value = new URL(url!);
          for (const parameter of [...value.searchParams.keys()])
            if (/^utm_|^(?:gclid|fbclid)$/iu.test(parameter))
              value.searchParams.delete(parameter);
          return `${date}:${value.href.replace(/\/$/u, "")}`;
        });
      const duplicate = urls.some((url) => seenJobs.has(url));
      urls.forEach((url) => seenJobs.add(url));
      if (!duplicate)
        add({
          key: `job:${app.id}`,
          kind: "job",
          date,
          title: app.role,
          organization: app.organization,
          location: app.location?.trim() ?? "",
          source:
            app.applicationType === "spontaneous"
              ? "Registrerad spontanansökan"
              : app.appliedOn
                ? "Ansökningsdatum bekräftat"
                : "Datum från markeringen Skickad",
          url: documentUrl(app.advertisement?.url ?? "") || undefined,
          applicationId: app.id,
          ...(app.applicationType
            ? { applicationType: app.applicationType }
            : {}),
          defaultIncluded: true,
        });
    }
    for (const interview of app.interviews ?? []) {
      interviewMeetings.add(interview.meetingActivityId);
      const meeting = activityById.get(interview.meetingActivityId);
      if (
        meeting?.status === "skipped" ||
        (!interview.completedAt && meeting?.status !== "done")
      )
        continue;
      add({
        key: `interview:${app.id}:${interview.id}`,
        kind: "interview",
        date: meeting?.date ?? interview.date,
        title: app.role,
        organization: app.organization,
        location: app.location?.trim() ?? "",
        source: "Intervju markerad som genomförd",
        defaultIncluded: true,
      });
    }
  }
  const loggedContacts = new Set<string>();
  for (const contact of data.contacts ?? []) {
    for (const entry of contact.entries) {
      if (
        !entry.channel.trim() ||
        entry.channel.trim().toLocaleLowerCase("sv-SE") === "anteckning" ||
        !inPeriod(entry.date)
      )
        continue;
      loggedContacts.add(`${contact.id}:${entry.date}`);
      add({
        key: `contact:${contact.id}:${entry.id}`,
        kind: "contact",
        date: entry.date,
        title: `Kontakt via ${entry.channel.toLocaleLowerCase("sv-SE")}`,
        organization: contact.organization || contact.name,
        location: "",
        source: `Kontaktlogg: ${contact.name}`,
        defaultIncluded: false,
      });
    }
  }
  const seenActivities = new Set<string>();
  const completedActions = new Set<string>();
  for (const action of data.careerActions ?? []) {
    const fulfilled = action.updates
      ?.filter((update) => update.kind === "fulfilled")
      .at(-1);
    if (
      action.status !== "done" ||
      !fulfilled ||
      !isLocalDate(fulfilled.date) ||
      fulfilled.date > asOf
    )
      continue;
    completedActions.add(action.id);
    if (
      action.contactId &&
      loggedContacts.has(`${action.contactId}:${fulfilled.date}`)
    )
      continue;
    const app = applications.find(
      (application) => application.id === action.applicationId,
    );
    const contact = data.contacts?.find(
      (value) => value.id === action.contactId,
    );
    if (app && sentDates.get(app.id) === fulfilled.date) continue;
    add({
      key: `action:${action.id}:${fulfilled.id}`,
      kind: action.contactId ? "contact" : "search",
      date: fulfilled.date,
      title: action.title,
      organization: app?.organization ?? contact?.organization ?? "",
      location: "",
      source: "Uppföljning markerad som genomförd",
      defaultIncluded: false,
    });
  }
  for (const activity of activities) {
    const key = `activity:${activity.id}:${activity.date}`;
    if (
      activity.status !== "done" ||
      !inPeriod(activity.date) ||
      activity.routine ||
      interviewMeetings.has(activity.id) ||
      (activity.careerActionId &&
        completedActions.has(activity.careerActionId)) ||
      seenActivities.has(key) ||
      /veckoincheck|(?:måndags|fredags|dags|vecko)check|stänga veckan/iu.test(
        activity.title,
      ) ||
      !["career", "networking", "learning"].includes(activity.categoryId)
    )
      continue;
    seenActivities.add(key);
    if (
      activity.contactId &&
      loggedContacts.has(`${activity.contactId}:${activity.date}`)
    )
      continue;
    if (
      [activity.applicationId, ...(activity.jobApplicationIds ?? [])].some(
        (id) => id && sentDates.get(id) === activity.date,
      )
    )
      continue;
    const app = applications.find(
      (application) => application.id === activity.applicationId,
    );
    const contact = data.contacts?.find(
      (value) => value.id === activity.contactId,
    );
    add({
      key,
      kind:
        activity.categoryId === "learning"
          ? "learning"
          : activity.categoryId === "networking"
            ? "contact"
            : "search",
      date: activity.date,
      title: activity.title,
      organization: app?.organization ?? contact?.organization ?? "",
      location: "",
      source: "Kalenderpass markerat som genomfört",
      defaultIncluded: false,
    });
  }
  rows.sort(
    (a, b) =>
      a.date.localeCompare(b.date) || a.title.localeCompare(b.title, "sv"),
  );
  return { month, start, end, reportingMonth: nextMonth, rows, undated };
}
export type ActivityReport = ReturnType<typeof activityReport>;

export function chooseReportRow(
  data: AppData,
  row: ReportRow,
  included: boolean,
): AppData {
  const choices = { ...data.jobSearch?.activityReportChoices };
  if (included === row.defaultIncluded) delete choices[row.key];
  else choices[row.key] = included;
  if (Object.keys(choices).length > 10000)
    throw new Error("För många sparade rapportval.");
  return {
    ...data,
    jobSearch: { ...data.jobSearch, activityReportChoices: choices },
  };
}

export function saveReportApplicationDetails(
  data: AppData,
  id: string,
  appliedOn: string,
  location: string,
  now = new Date(),
): AppData {
  const app = data.applications?.find((application) => application.id === id);
  if (!app) throw new Error("Ansökan finns inte kvar.");
  const current = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Stockholm",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  if (!isLocalDate(appliedOn) || appliedOn > current)
    throw new Error("Ange datumet då du skickade ansökan, senast idag.");
  if (location.trim().length > 200)
    throw new Error("Arbetsorten får vara högst 200 tecken.");
  if (app.appliedOn === appliedOn && (app.location ?? "") === location.trim())
    return data;
  if ((app.history?.length ?? 0) >= 10000)
    throw new Error("Ansökans historik är full.");
  return {
    ...data,
    applications: data.applications!.map((application) =>
      application.id !== id
        ? application
        : {
            ...application,
            appliedOn,
            location: location.trim(),
            history: [
              ...(application.history ?? []),
              {
                id: uid(),
                kind: "note",
                date: current,
                recordedAt: now.toISOString(),
                notes: `Ansökningsdatum för rapportunderlag bekräftat: ${appliedOn}.${location.trim() ? ` Arbetsort: ${location.trim()}.` : ""}`,
              },
            ],
          },
    ),
  };
}

export function activityReportText(report: ActivityReport) {
  const selected = report.rows.filter((row) => row.included);
  return [
    `AKTIVITETSUNDERLAG – ${reportMonthLabel(report.month)}`,
    `Period: ${report.start}–${report.end}`,
    `Sökta jobb: ${selected.filter((row) => row.kind === "job").length}`,
    `Genomförda intervjuer: ${selected.filter((row) => row.kind === "interview").length}`,
    `Övriga valda aktiviteter: ${selected.filter((row) => !["job", "interview"].includes(row.kind)).length}`,
    "",
    ...selected.map((row) =>
      [
        `${row.date} · ${reportActivityLabel(row)} · ${row.title}`,
        row.organization
          ? `Arbetsgivare/organisation: ${row.organization}`
          : "",
        row.kind === "job"
          ? `Arbetsort: ${row.location || "Ej ifylld"}`
          : row.location,
        row.url ?? "",
      ]
        .filter(Boolean)
        .join("\n"),
    ),
  ].join("\n\n");
}
export function activityReportCsv(report: ActivityReport) {
  const cell = (value: string) =>
    `"${(/^\s*[=+\-@]|^[\t\r\n]/u.test(value) ? "'" : "") + value.replaceAll('"', '""')}"`;
  return (
    "\uFEFF" +
    [
      [
        "Datum",
        "Aktivitet",
        "Tjänst eller aktivitet",
        "Arbetsgivare/organisation",
        "Arbetsort",
        "Annonslänk",
      ],
      ...report.rows
        .filter((row) => row.included)
        .map((row) => [
          row.date,
          reportActivityLabel(row),
          row.title,
          row.organization,
          row.location,
          row.url ?? "",
        ]),
    ]
      .map((row) => row.map(cell).join(";"))
      .join("\r\n")
  );
}
