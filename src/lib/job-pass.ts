import type { AppData, JobApplication } from "./types";
import { addDays, planningBoundary, weekday } from "./date";
import { isLocalDate } from "./google-time";
import { isClosedApplication } from "./application-overview";
import { suggestedFollowUpDate } from "./application-flow";
import { markApplicationSent } from "./job-workspace";

export function jobStatus(job: JobApplication) {
  if (isClosedApplication(job)) return "Avslutad";
  return job.status === "draft" ? "Pågår" : "Skickad";
}

export function finishBy(deadline: string, date: string) {
  if (!deadline || !isLocalDate(deadline)) return addDays(date, 2);
  if (deadline < date) return "";
  let target = addDays(deadline, -1);
  while (weekday(target) >= 5) target = addDays(target, -1);
  return target < date ? date : target;
}

export function nextDraft(data: AppData, skip: string[], date: string) {
  return (data.applications ?? [])
    .filter(a => a.status === "draft" && !skip.includes(a.id) && (!a.deadline || a.deadline >= date))
    .sort((a,b) => (a.deadline || "9999").localeCompare(b.deadline || "9999"))[0];
}

export function registerSent(data: AppData, id: string, now = new Date()) {
  const date = planningBoundary(now).date;
  const job = data.applications?.find(a => a.id === id);
  const followUp = suggestedFollowUpDate(date, job?.deadline);
  const next = markApplicationSent(data, id, followUp, now);
  return {
    ...next,
    applications: next.applications!.map(a => a.id === id ? { ...a, appliedOn: date } : a),
  };
}

export type SentChange = { id: string; before: AppData; after: AppData };

export function undoSent(data: AppData, change: SentChange): AppData | null {
  const { id, before, after } = change;
  const original = before.applications?.find(a => a.id === id);
  const related = (state: AppData) => JSON.stringify([
    state.applications?.find(a => a.id === id),
    state.careerActions?.filter(action => action.applicationId === id) ?? [],
  ]);
  if (!original || related(data) !== related(after)) return null;
  return {
    ...data,
    applications: data.applications!.map(a => a.id === id ? original : a),
    ...(data.careerActions ? { careerActions: data.careerActions.map(action =>
      action.applicationId === id ? before.careerActions?.find(old => old.id === action.id) ?? action : action
    ) } : {}),
  };
}
