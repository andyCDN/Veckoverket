import { expect, it } from "vitest";
import { registerSpontaneousApplication } from "../lib/spontaneous-applications";
import {
  activityReport,
  activityReportCsv,
  activityReportText,
} from "../lib/activity-report";
import { activityReportFixture } from "./fixtures/activity-report";
import { decodeData } from "../lib/storage";
import { jobWorkspace } from "../lib/job-workspace";
import { applicationStage } from "../lib/application-flow";
import { saveApplication } from "../lib/applications";

const now = new Date("2026-12-02T10:00:00Z");
const input = {
  organization: " Ideella föreningen ",
  role: " Verksamhetsutvecklare ",
  appliedOn: "2026-11-18",
  location: " Stockholm ",
};

it("registrerar en skickad spontanansökan utan annons, bokningar eller påhittad uppföljning", () => {
  const data = activityReportFixture(),
    before = structuredClone(data);
  const next = registerSpontaneousApplication(data, input, now),
    app = next.applications!.at(-1)!;
  expect(app).toMatchObject({
    applicationType: "spontaneous",
    status: "sent",
    organization: "Ideella föreningen",
    role: "Verksamhetsutvecklare",
    appliedOn: "2026-11-18",
    location: "Stockholm",
    deadline: "",
    nextAction: "",
    followUpDate: "",
  });
  expect(app.advertisement).toBeUndefined();
  expect(app.history).toContainEqual(
    expect.objectContaining({
      kind: "status",
      status: "sent",
      date: "2026-11-18",
    }),
  );
  expect(applicationStage(app)).toBe("waiting");
  expect(
    jobWorkspace(next, { date: "2026-12-02", minute: 660 }).find(
      (row) => row.application.id === app.id,
    )?.lane,
  ).toBe("waiting");
  expect(next.weeks).toBe(data.weeks);
  expect(next.contacts).toBe(data.contacts);
  expect(next.careerActions).toBe(data.careerActions);
  expect(next.applications!.slice(0, -1)).toEqual(data.applications);
  expect(data).toEqual(before);
});

it("tar med spontanansökan i rätt månad, text och CSV som ett sökt jobb", () => {
  const next = registerSpontaneousApplication(
      activityReportFixture(),
      input,
      now,
    ),
    app = next.applications!.at(-1)!;
  const report = activityReport(next, "2026-11", "2026-12-02");
  expect(report.rows.find((row) => row.applicationId === app.id)).toMatchObject(
    {
      kind: "job",
      applicationType: "spontaneous",
      date: "2026-11-18",
      included: true,
      location: "Stockholm",
    },
  );
  expect(report.undated.some((value) => value.id === app.id)).toBe(false);
  expect(activityReportText(report)).toContain("Sökta jobb: 3");
  expect(activityReportText(report)).toContain(
    "2026-11-18 · Spontanansökan · Verksamhetsutvecklare",
  );
  expect(activityReportCsv(report)).toContain(
    '"2026-11-18";"Spontanansökan";"Verksamhetsutvecklare";"Ideella föreningen";"Stockholm";""',
  );
  expect(
    activityReport(next, "2026-12", "2026-12-02").rows.some(
      (row) => row.applicationId === app.id,
    ),
  ).toBe(false);
});

it("bevarar typ och skickatdatum i backup och efter senare avslag", () => {
  const next = registerSpontaneousApplication(
    activityReportFixture(),
    input,
    now,
  );
  const app = next.applications!.at(-1)!;
  next.applications = next.applications!.map((value) =>
    value.id === app.id
      ? saveApplication(value, { ...value, status: "rejected" }, now)
      : value,
  );
  const restored = decodeData(JSON.stringify(next));
  expect(restored.applications!.at(-1)).toMatchObject({
    applicationType: "spontaneous",
    appliedOn: "2026-11-18",
    status: "rejected",
  });
  expect(
    activityReport(restored, "2026-11", "2026-12-02").rows.find(
      (row) => row.applicationId === app.id,
    )?.date,
  ).toBe("2026-11-18");
});

it("hindrar dubbelregistrering men tillåter en ny ansökan till samma arbetsgivare ett annat datum", () => {
  const first = registerSpontaneousApplication(
    activityReportFixture(),
    input,
    now,
  );
  expect(() =>
    registerSpontaneousApplication(
      first,
      {
        ...input,
        organization: "IDEELLA  FÖRENINGEN",
        role: "verksamhetsutvecklare",
      },
      now,
    ),
  ).toThrow("redan registrerad");
  const second = registerSpontaneousApplication(
    first,
    { ...input, appliedOn: "2026-11-25" },
    now,
  );
  expect(
    activityReport(second, "2026-11", "2026-12-02").rows.filter(
      (row) => row.applicationType === "spontaneous",
    ),
  ).toHaveLength(2);
});

it("blandar inte ihop en annonsansökan med en spontanansökan", () => {
  const next = registerSpontaneousApplication(
    activityReportFixture(),
    input,
    now,
  );
  next.applications!.at(-1)!.applicationType = "advertised";
  const result = registerSpontaneousApplication(next, input, now);
  expect(
    activityReport(result, "2026-11", "2026-12-02").rows.filter(
      (row) => row.organization === "Ideella föreningen",
    ),
  ).toHaveLength(2);
});

it("avvisar felaktiga fält och framtida skickatdatum utan att ändra planen", () => {
  const data = activityReportFixture(),
    before = structuredClone(data);
  for (const patch of [
    { organization: " " },
    { role: "" },
    { role: "x".repeat(201) },
    { location: "x".repeat(201) },
    { appliedOn: "2026-02-30" },
    { appliedOn: "2026-12-03" },
    { appliedOn: "" },
  ])
    expect(() =>
      registerSpontaneousApplication(data, { ...input, ...patch }, now),
    ).toThrow();
  expect(data).toEqual(before);
  expect(
    registerSpontaneousApplication(
      data,
      { ...input, appliedOn: "2026-12-02" },
      new Date("2026-12-01T23:30:00Z"),
    ).applications!.at(-1)?.appliedOn,
  ).toBe("2026-12-02");
});

it("godtar gamla poster utan typ men avvisar ogiltiga typer vid import", () => {
  const data = activityReportFixture();
  expect(() => decodeData(JSON.stringify(data))).not.toThrow();
  for (const type of ["unknown", true, null, []]) {
    const invalid = structuredClone(data);
    (invalid.applications![0] as any).applicationType = type;
    expect(() => decodeData(JSON.stringify(invalid))).toThrow("ansökan");
  }
});
