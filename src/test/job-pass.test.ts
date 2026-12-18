import { expect, it } from "vitest";
import { applicationFlowFixture } from "./fixtures/application-flow";
import { finishBy, nextDraft, jobStatus, registerSent, undoSent } from "../lib/job-pass";
import { activityReport } from "../lib/activity-report";
import { jobWorkspace } from "../lib/job-workspace";
import { decodeData } from "../lib/storage";

const now = new Date("2026-11-23T09:00:00Z");
const date = "2026-11-23";

it("föreslår en vardag före deadline och aldrig ett passerat datum", () => {
  expect(finishBy("2026-11-30", date)).toBe("2026-11-27");
  expect(finishBy(date, date)).toBe(date);
  expect(finishBy("2026-11-22", date)).toBe("");
  expect(finishBy("", date)).toBe("2026-11-25");
});

it("väljer ett utkast i taget och hoppar över passerade jobb", () => {
  const data = applicationFlowFixture();
  expect(nextDraft(data, [], date)?.id).toBe("draft");
  expect(nextDraft(data, ["draft"], date)?.id).toBe("second");
  expect(nextDraft(data, [], "2026-12-03")).toBeUndefined();
});

it("bevarar händelser när statusar grupperas", () => {
  const job = applicationFlowFixture().applications![0];
  expect(jobStatus(job)).toBe("Pågår");
  expect(jobStatus({ ...job, status: "interview" })).toBe("Skickad");
  expect(jobStatus({ ...job, status: "rejected" })).toBe("Avslutad");
});

it("registrerar datum, rapport och bevakning i ett steg utan dubbletter", () => {
  const data = registerSent(applicationFlowFixture(), "draft", now);
  expect(data.applications[0]).toMatchObject({appliedOn:date, followUpDate:"2026-12-04"});
  expect(jobWorkspace(data, {date, minute:600}).find(r => r.application.id === "draft")?.lane).toBe("waiting");
  expect(activityReport(data, "2026-11", date).rows.filter(r => r.key === "job:draft")).toHaveLength(1);
  expect(nextDraft(data, [], date)?.id).toBe("second");
  expect(() => decodeData(JSON.stringify(data))).not.toThrow();
  expect(() => registerSent(data, "draft", now)).toThrow();
});

it("ångrar bara senaste markeringen och skyddar senare ändringar", () => {
  const before = applicationFlowFixture();
  const after = registerSent(before, "draft", now);
  const change = {id:"draft", before, after};
  expect(undoSent(after, change)).toEqual(before);
  const newer = structuredClone(after);
  newer.applications[0].notes = "Ändrad";
  expect(undoSent(newer, change)).toBeNull();
});
