import { expect, it } from "vitest";
import {
  activityReport,
  activityReportCsv,
  activityReportText,
  applicationSentDate,
  chooseReportRow,
  previousReportMonth,
  reportMonthOffset,
  saveReportApplicationDetails,
} from "../lib/activity-report";
import { activityReportFixture } from "./fixtures/activity-report";
import { decodeData } from "../lib/storage";
import { readJobNavigation } from "../lib/use-job-navigation";
const asOf = "2026-12-02";

it("samlar rätt månads sökta jobb även efter avslag och räknar inte dubbletter eller omsänd status", () => {
  const data = activityReportFixture(),
    before = structuredClone(data);
  const report = activityReport(data, "2026-11", asOf);
  expect(
    report.rows
      .filter((row) => row.kind === "job")
      .map((row) => [row.applicationId, row.date]),
  ).toEqual([
    ["first", "2026-11-01"],
    ["last", "2026-11-30"],
  ]);
  expect(report.undated.map((app) => app.id)).toEqual(["unknown"]);
  expect(data).toEqual(before);
  expect(
    applicationSentDate(
      data.applications!.find((app) => app.id === "unknown")!,
    ),
  ).toBeUndefined();
});

it("räknar endast genomförda intervjuer och håller övriga aktiviteter valbara utan privata anteckningar", () => {
  const report = activityReport(activityReportFixture(), "2026-11", asOf);
  expect(
    report.rows
      .filter((row) => row.kind === "interview")
      .map((row) => row.date),
  ).toEqual(["2026-11-19"]);
  expect(
    report.rows
      .filter((row) => !["job", "interview"].includes(row.kind))
      .map((row) => [row.kind, row.date, row.included]),
  ).toEqual([
    ["contact", "2026-11-05", false],
    ["learning", "2026-11-12", false],
    ["search", "2026-11-22", false],
    ["search", "2026-11-23", false],
  ]);
  expect(report.rows).toHaveLength(7);
  const text = activityReportText(report);
  expect(text).toContain("Sökta jobb: 2");
  expect(text).toContain("Genomförda intervjuer: 1");
  expect(text).not.toMatch(
    /PRIVAT|Privat|Hemlig|Kurs i projektledning|Framtida/,
  );
});

it("hanterar månadsgränser, skottår och rapportering följande månad", () => {
  expect(previousReportMonth("2027-01-01")).toBe("2026-12");
  expect(reportMonthOffset("2026-12", 1)).toBe("2027-01");
  expect(
    activityReport(activityReportFixture(), "2028-02", "2028-03-01"),
  ).toMatchObject({
    start: "2028-02-01",
    end: "2028-02-29",
    reportingMonth: "2028-03",
  });
  const report = activityReport(activityReportFixture(), "2026-12", asOf);
  expect(
    report.rows
      .filter((row) => row.kind === "job")
      .map((row) => row.applicationId),
  ).toEqual(["december"]);
  expect(report.rows.some((row) => row.date > asOf)).toBe(false);
  for (const invalid of ["", "2026-13", "2026-2", "abc"])
    expect(() => reportMonthOffset(invalid, 0)).toThrow("rapportmånad");
});

it("sparar rapportval privat utan att ändra kalender, ansökningar eller CV", () => {
  const data = activityReportFixture();
  const course = activityReport(data, "2026-11", asOf).rows.find(
    (row) => row.kind === "learning",
  )!;
  const next = chooseReportRow(data, course, true);
  expect(activityReportText(activityReport(next, "2026-11", asOf))).toContain(
    "Kurs i projektledning",
  );
  expect(next.applications).toEqual(data.applications);
  expect(next.weeks).toEqual(data.weeks);
  expect(decodeData(JSON.stringify(next)).jobSearch).toEqual(next.jobSearch);
  const reset = chooseReportRow(next, course, false);
  expect(reset.jobSearch?.activityReportChoices).toEqual({});
});

it("låter användaren bekräfta ett faktiskt skickatdatum och en ort utan att ändra ansökans status", () => {
  const data = activityReportFixture();
  const next = saveReportApplicationDetails(
    data,
    "unknown",
    "2026-11-18",
    " Distans ",
    new Date("2026-12-02T10:00:00Z"),
  );
  expect(next.applications!.find((app) => app.id === "unknown")).toMatchObject({
    appliedOn: "2026-11-18",
    location: "Distans",
    status: "sent",
    nextAction: "",
  });
  expect(
    activityReport(next, "2026-11", asOf).rows.filter(
      (row) => row.kind === "job",
    ),
  ).toHaveLength(3);
  expect(activityReport(next, "2026-11", asOf).undated).toHaveLength(0);
  expect(next.weeks).toEqual(data.weeks);
  expect(next.contacts).toEqual(data.contacts);
  expect(next.careerActions).toEqual(data.careerActions);
  expect(decodeData(JSON.stringify(next)).applications).toEqual(
    next.applications,
  );
  expect(() =>
    saveReportApplicationDetails(
      data,
      "unknown",
      "2026-12-03",
      "",
      new Date("2026-12-02T10:00:00Z"),
    ),
  ).toThrow("senast idag");
  expect(() =>
    saveReportApplicationDetails(
      data,
      "unknown",
      "2026-02-30",
      "",
      new Date("2026-12-02T10:00:00Z"),
    ),
  ).toThrow();
});

it("CSV bevarar svenska tecken och citattecken men neutraliserar kalkylbladsformler", () => {
  const data = activityReportFixture();
  data.applications![0].role = '=HYPERLINK("https://example.org")';
  data.applications![0].organization = 'Bolaget; "Öst"';
  const csv = activityReportCsv(activityReport(data, "2026-11", asOf));
  expect(csv.startsWith("\uFEFF")).toBe(true);
  expect(csv).toContain(`"'=HYPERLINK(""https://example.org"")"`);
  expect(csv).toContain('"Bolaget; ""Öst"""');
  expect(csv).not.toMatch(/PRIVAT|Kurs i projektledning/);
  data.applications![0].organization = " =SUM(1;2)";
  expect(activityReportCsv(activityReport(data, "2026-11", asOf))).toContain(
    '"\' =SUM(1;2)"',
  );
});

it("avvisar trasiga rapportval och datum i backup och återställer rapportnavigation per konto", () => {
  for (const choices of [
    [],
    null,
    { "job:x": "ja" },
    JSON.parse('{"__proto__":true}'),
    { "job:x": 0 },
  ]) {
    const data = activityReportFixture();
    data.jobSearch = { activityReportChoices: choices as any };
    expect(() => decodeData(JSON.stringify(data))).toThrow();
  }
  const data = activityReportFixture();
  data.applications![0].appliedOn = "2026-02-30";
  expect(() => decodeData(JSON.stringify(data))).toThrow("ansökan");
  const navigation = {
    tab: "report",
    lane: "todo",
    query: "",
    detailId: null,
    lastId: null,
    scrolls: {},
    reportMonth: "2026-11",
  };
  expect(readJobNavigation(JSON.stringify(navigation))).toEqual(navigation);
  expect(
    readJobNavigation(
      JSON.stringify({ ...navigation, reportMonth: "2026-13" }),
    ),
  ).toBeNull();
});
