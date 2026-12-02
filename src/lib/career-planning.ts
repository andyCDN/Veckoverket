import { dayBounds, fixedDayBreaks, usesWeekTemplate } from "./week-template";
import { applicationDeadlineActive } from "./application-deadlines";
import { validateApplicationMaterials } from "./application-materials";
import { validateDismissedJobUrls } from "./job-removal";
import { validateCareerAction } from "./career-actions";
import {
  activityDeadline,
  jobShare,
  planningLimitError,
} from "./planning-insights";
import type { Activity, AppData, Deadline, Settings, WeekPlan } from "./types";
import { addDays, monday, planningBoundary, weekday, time, uid } from "./date";
import { generateWeek, plannedDays, validateMove } from "./planner";
import { blocksTime } from "./external-calendar";
import { isLocalDate } from "./google-time";
import { fitsFixedWeek } from "./fixed-week-policy";

export type PlanningPreview = {
  data: AppData;
  activities: Activity[];
  errors: string[];
  unplaced?: Activity[];
};

// Lunch/family reservations also apply to imported or explicitly empty weeks.
function fits(a: Activity, held: Activity[], s: Settings) {
  if (
    !fitsFixedWeek(a, s) ||
    !plannedDays(s).includes(weekday(a.date)) ||
    a.start < dayBounds(s, a.date).start ||
    a.end > dayBounds(s, a.date).end
  )
    return false;
  const reservations = [
    ...fixedDayBreaks(s, a.date),
    ...held.filter((b) => b.date === a.date && blocksTime(b)),
  ];
  return reservations.every(
    (b) => a.end + s.buffer <= b.start || a.start >= b.end + s.buffer,
  );
}

/** Explicit, atomic day proposal. No change to past, started, completed, skipped,
 * protected, recurring or imported activities; all other days remain identical. */
export function replanDay(
  data: AppData,
  boundary = planningBoundary(),
): PlanningPreview {
  const week = monday(boundary.date),
    plan = data.weeks[week];
  if (!plan)
    return {
      data,
      activities: [],
      errors: ["Det finns ingen sparad plan för dagen."],
    };
  const s = plan.rules ?? data.settings;
  const movable = plan.activities.filter(
    (a) =>
      a.date === boundary.date &&
      a.start >= boundary.minute &&
      a.status === "planned" &&
      a.blockType === "flexible" &&
      !a.external &&
      !a.recurrenceId &&
      !a.routine &&
      (!a.deadlineId || Boolean(activityDeadline(data, a))) &&
      (a.categoryId !== "music" || s.musicMovable) &&
      data.categories.find((c) => c.id === a.categoryId)?.movable,
  );
  const moving = new Set(movable.map((a) => a.id));
  const held = plan.activities.filter((a) => !moving.has(a.id));
  const placed: Activity[] = [];
  const unplaced: Activity[] = [],
    remaining = [...movable];
  const allHeld = Object.entries(data.weeks).flatMap(([key, p]) =>
    key === week ? held : p.activities,
  );
  const dueKey = (a: Activity) => {
    const due = activityDeadline(data, a);
    return due ? `${due.date}-${String(due.minute).padStart(4, "0")}` : "9999";
  };
  const step = (a: Activity) =>
    data.deadlines
      ?.find((d) => d.id === a.deadlineId)
      ?.steps.findIndex((v) => v.id === a.deadlineStepId) ?? -1;
  const compare = (a: Activity, b: Activity) =>
    dueKey(a).localeCompare(dueKey(b)) ||
    b.priority - a.priority ||
    a.start - b.start ||
    a.id.localeCompare(b.id);
  while (remaining.length) {
    const eligible = remaining
      .filter(
        (a) =>
          !remaining.some(
            (b) =>
              a.deadlineId &&
              b.deadlineId === a.deadlineId &&
              step(b) >= 0 &&
              step(b) < step(a),
          ),
      )
      .sort(compare);
    const first = eligible[0];
    const totals = jobShare(held);
    const score = (a: Activity) => {
      const career =
          totals.career + (a.categoryId === "career" ? a.end - a.start : 0),
        network =
          totals.networking +
          (a.categoryId === "networking" ? a.end - a.start : 0);
      return career + network
        ? Math.abs(career / (career + network) - 0.75)
        : 1;
    };
    const tied = eligible.filter(
      (a) =>
        dueKey(a) === dueKey(first) &&
        a.priority === first.priority &&
        ["career", "networking"].includes(a.categoryId) &&
        !remaining.some(
          (b) =>
            a.deadlineId &&
            b.deadlineId === a.deadlineId &&
            step(b) >= 0 &&
            step(b) < step(a),
        ),
    );
    const a =
      ["career", "networking"].includes(first.categoryId) && tied.length > 1
        ? tied.sort((a, b) => score(a) - score(b) || compare(a, b))[0]
        : first;
    remaining.splice(remaining.indexOf(a), 1);
    if (
      unplaced.some(
        (b) =>
          a.deadlineId &&
          a.deadlineId === b.deadlineId &&
          step(b) >= 0 &&
          step(b) < step(a),
      )
    ) {
      unplaced.push(a);
      continue;
    }
    let moved: Activity | undefined;
    for (
      let start = Math.ceil(Math.max(s.start, boundary.minute) / 5) * 5;
      start + a.end - a.start <= dayBounds(s, boundary.date).end;
      start += 5
    ) {
      const candidate = {
        ...a,
        start,
        end: start + a.end - a.start,
        source: "manual" as const,
      };
      if (
        fits(candidate, held, s) &&
        !validateMove(a, candidate, held, s, data.categories) &&
        !planningLimitError(data, candidate, [...allHeld, ...placed])
      ) {
        moved = start === a.start ? a : candidate;
        break;
      }
    }
    if (!moved) {
      unplaced.push(a);
      continue;
    }
    placed.push(moved);
    held.push(moved);
  }
  if (unplaced.length)
    return {
      data,
      activities: [],
      unplaced,
      errors: [
        "Alla pass ryms inte i resten av dagen med sina deadlines och planeringsregler. Planen har inte ändrats.",
      ],
    };
  const byId = new Map(placed.map((a) => [a.id, a]));
  const activities = placed.filter((a) => {
    const old = movable.find((b) => b.id === a.id)!;
    return a.start !== old.start;
  });
  if (!activities.length) return { data, activities: [], errors: [] };
  return {
    data: {
      ...data,
      weeks: {
        ...data.weeks,
        [week]: {
          ...plan,
          activities: plan.activities.map((a) => byId.get(a.id) ?? a),
        },
      },
    },
    activities,
    errors: [],
  };
}

/** Steps are supplied in execution order, then placed backwards, latest first.
 * Existing plans are immutable constraints. Failed proposals never partially save. */
export function planDeadline(
  data: AppData,
  deadline: Deadline,
  boundary = planningBoundary(),
  options: {
    purpose?: "submission" | "interview";
    reuseGenerated?: boolean;
    onlyMissing?: boolean;
    fallbackDeadlineId?: string;
  } = {},
): PlanningPreview {
  const fail = (message: string): PlanningPreview => ({
    data,
    activities: [],
    errors: [message],
  });
  if (
    options.purpose !== "interview" &&
    !applicationDeadlineActive(data, deadline.applicationId)
  )
    return fail(
      "Ansökan är inte längre ett utkast. Planera eventuell uppföljning eller intervju från ansökan i stället.",
    );
  if (
    !isLocalDate(deadline.date) ||
    deadline.date < boundary.date ||
    deadline.date > addDays(boundary.date, 366) ||
    !Number.isInteger(deadline.minute) ||
    deadline.minute < 0 ||
    deadline.minute > 1440 ||
    !deadline.steps.length ||
    deadline.steps.length > 30 ||
    !data.categories.some(
      (c) => c.id === deadline.categoryId && c.id !== "google-calendar",
    ) ||
    deadline.steps.some(
      (s) =>
        !s.title.trim() ||
        !Number.isInteger(s.minutes) ||
        s.minutes < 5 ||
        s.minutes > 480,
    )
  )
    return fail("Ange en deadline inom ett år och delsteg på 5–480 minuter.");
  const existing = Object.values(data.weeks)
    .flatMap((p) => p.activities)
    .filter((a) => a.deadlineId === deadline.id);
  if (existing.length && !options.onlyMissing)
    return fail(
      "Deadlinen har redan kalenderpass. Redigera eller ta bort passen i kalendern innan du planerar igen.",
    );
  const weeks = { ...data.weeks };
  const placed: Activity[] = [];
  let latestDate = deadline.date,
    latestMinute = deadline.minute;
  for (const step of [...deadline.steps].reverse()) {
    const heldSteps = existing
      .filter((a) => a.deadlineStepId === step.id)
      .sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);
    if (options.onlyMissing && heldSteps.length) {
      if (
        heldSteps.some(
          (a) =>
            a.date > latestDate ||
            (a.date === latestDate && a.end > latestMinute),
        )
      )
        return fail(
          "Befintliga deadlinepass stämmer inte med delstegens ordning eller sluttiden. Kontrollera bokningarna i kalendern.",
        );
      const first = heldSteps[0];
      latestDate = first.date;
      latestMinute =
        first.start - (weeks[monday(first.date)].rules ?? data.settings).buffer;
      continue;
    }
    let result: Activity | undefined;
    for (
      let date = latestDate;
      date >= boundary.date && !result;
      date = addDays(date, -1)
    ) {
      const week = monday(date);
      let plan = weeks[week];
      if (!plan) {
        const generated = generateWeek(week, data).plan;
        plan = {
          ...generated,
          activities: generated.activities.filter(
            (a) =>
              usesWeekTemplate(data.settings) ||
              a.source !== "generated" ||
              a.blockType !== "flexible" ||
              a.routine,
          ),
        };
        weeks[week] = plan;
      }
      const s = plan.rules ?? data.settings;
      const endLimit = Math.min(
        dayBounds(s, date).end,
        date === latestDate ? latestMinute : 1440,
      );
      if (options.reuseGenerated) {
        const slot = plan.activities
          .filter(
            (a) =>
              a.date === date &&
              a.categoryId === deadline.categoryId &&
              ((a.source === "generated" &&
                !a.deadlineId &&
                !a.applicationId) ||
                (options.fallbackDeadlineId !== undefined &&
                  a.deadlineId === options.fallbackDeadlineId &&
                  a.deadlineStepId === "work" &&
                  a.applicationId === deadline.applicationId)) &&
              a.status === "planned" &&
              a.blockType === "flexible" &&
              !a.external &&
              !a.recurrenceId &&
              !a.routine &&
              !a.followUpOf &&
              !a.contactId &&
              a.end <= endLimit &&
              a.end - a.start >= step.minutes &&
              a.start >=
                Math.max(
                  s.start,
                  date === boundary.date ? boundary.minute : 0,
                ) &&
              fits(
                a,
                plan.activities.filter((held) => held.id !== a.id),
                s,
              ),
          )
          .sort((a, b) => b.end - a.end || a.id.localeCompare(b.id))[0];
        if (slot)
          result = {
            ...slot,
            title: `${deadline.title}: ${step.title}`,
            description: `${slot.description}${slot.description ? "\n" : ""}Tidigare pass: ${slot.title}\nDeadline ${deadline.date} kl. ${time(deadline.minute)}`,
            source: "manual",
            priority: 5,
            deadlineId: deadline.id,
            deadlineStepId: step.id,
            applicationId: deadline.applicationId,
          };
      }
      if (result) break;
      for (
        let end = Math.floor(endLimit / 5) * 5;
        end - step.minutes >=
        Math.max(s.start, date === boundary.date ? boundary.minute : 0);
        end -= 5
      ) {
        const candidate: Activity = {
          id: `deadline-${deadline.id}-${step.id}`,
          title: `${deadline.title}: ${step.title}`,
          description: `Deadline ${deadline.date}`,
          categoryId: deadline.categoryId,
          date,
          start: end - step.minutes,
          end,
          estimatedMinutes: step.minutes,
          blockType: "flexible",
          priority: 5,
          status: "planned",
          source: "manual",
          deadlineId: deadline.id,
          deadlineStepId: step.id,
          applicationId: deadline.applicationId,
        };
        if (fits(candidate, plan.activities, s)) {
          result = candidate;
          break;
        }
      }
    }
    if (!result)
      return fail(
        `”${step.title}” ryms inte före deadline. Frigör tid eller ändra delstegen. Planen har inte ändrats.`,
      );
    const week = monday(result.date);
    weeks[week] = {
      ...weeks[week],
      activities: weeks[week].activities.some((a) => a.id === result!.id)
        ? weeks[week].activities.map((a) => (a.id === result!.id ? result! : a))
        : [...weeks[week].activities, result],
    };
    placed.push(result);
    latestDate = result.date;
    latestMinute = result.start - (weeks[week].rules ?? data.settings).buffer;
  }
  // Do not persist unused weeks inspected while searching for space.
  const changed: Record<string, WeekPlan> = { ...data.weeks };
  for (const a of placed) changed[monday(a.date)] = weeks[monday(a.date)];
  return {
    data: { ...data, weeks: changed },
    activities: placed.reverse(),
    errors: [],
  };
}

export function validateCareerData(d: AppData) {
  validateDismissedJobUrls(d.dismissedJobUrls);
  const text = (v: unknown, max = 4000): v is string =>
    typeof v === "string" && v.length <= max;
  const date = (v: unknown) =>
    v === "" || (typeof v === "string" && isLocalDate(v));
  function records(value: unknown): Record<string, any>[] {
    if (!Array.isArray(value) || value.length > 10000)
      throw new Error("Jobb- och nätverksdata är ogiltiga.");
    const ids = new Set();
    for (const r of value) {
      if (!r || !text(r.id, 200) || !r.id.trim() || ids.has(r.id))
        throw new Error("Jobb- och nätverksdata har ogiltiga id:n.");
      ids.add(r.id);
    }
    return value;
  }
  for (const a of records(d.careerActions === undefined ? [] : d.careerActions))
    validateCareerAction(a as import("./types").CareerAction);
  for (const a of records(d.applications === undefined ? [] : d.applications)) {
    if (
      !text(a.organization, 200) ||
      !a.organization.trim() ||
      !text(a.role, 200) ||
      !a.role.trim() ||
      !["draft", "sent", "interview", "offer", "rejected", "closed"].includes(
        a.status,
      ) ||
      !date(a.deadline) ||
      !date(a.followUpDate) ||
      !text(a.nextAction) ||
      (a.applicationType !== undefined &&
        !["advertised", "spontaneous"].includes(a.applicationType)) ||
      (a.appliedOn !== undefined && !date(a.appliedOn)) ||
      (a.location !== undefined && !text(a.location, 200)) ||
      (a.nextActionReason !== undefined && !text(a.nextActionReason)) ||
      (a.nextActionOwner !== undefined && !text(a.nextActionOwner, 200)) ||
      (a.nextActionKind !== undefined &&
        !["task", "waiting"].includes(a.nextActionKind)) ||
      (a.nextActionId !== undefined &&
        (!text(a.nextActionId, 200) || !a.nextActionId.trim())) ||
      !text(a.notes)
    )
      throw new Error("En ansökan är ogiltig.");
    validateApplicationMaterials(a as import("./types").JobApplication);
    if (a.interviews !== undefined)
      for (const i of records(a.interviews)) {
        if (
          !text(i.title, 200) ||
          !i.title.trim() ||
          !date(i.date) ||
          !i.date ||
          !Number.isInteger(i.start) ||
          !Number.isInteger(i.end) ||
          i.start < 0 ||
          i.end > 1440 ||
          i.end <= i.start ||
          !text(i.location, 1000) ||
          !text(i.meetingActivityId, 200) ||
          !i.meetingActivityId.trim() ||
          (i.preparationActivityId !== undefined &&
            (!text(i.preparationActivityId, 200) ||
              !i.preparationActivityId.trim())) ||
          (i.contactId !== undefined &&
            (!text(i.contactId, 200) || !i.contactId.trim())) ||
          !text(i.preparationNotes) ||
          !text(i.outcomeNotes) ||
          (i.feedbackNotes !== undefined && !text(i.feedbackNotes)) ||
          (i.completedAt !== undefined &&
            (!text(i.completedAt, 100) ||
              !Number.isFinite(Date.parse(i.completedAt))))
        )
          throw new Error("En intervju är ogiltig.");
        if (i.preparationChecklist !== undefined) {
          if (
            !Array.isArray(i.preparationChecklist) ||
            i.preparationChecklist.length > 30
          )
            throw new Error("Intervjuns förberedelsepunkter är ogiltiga.");
          for (const item of records(i.preparationChecklist))
            if (
              !text(item.title, 200) ||
              !item.title.trim() ||
              typeof item.done !== "boolean"
            )
              throw new Error("En förberedelsepunkt är ogiltig.");
        }
      }
    if (
      a.contactIds !== undefined &&
      (!Array.isArray(a.contactIds) ||
        a.contactIds.length > 1000 ||
        new Set(a.contactIds).size !== a.contactIds.length ||
        !a.contactIds.every((id: unknown) => text(id, 200) && id.trim()))
    )
      throw new Error("Ansökans kontaktkopplingar är ogiltiga.");
    if (a.history !== undefined)
      for (const e of records(a.history)) {
        if (
          !date(e.date) ||
          !e.date ||
          !text(e.recordedAt, 100) ||
          !Number.isFinite(Date.parse(e.recordedAt)) ||
          ![
            "created",
            "status",
            "action",
            "contact",
            "interview",
            "feedback",
            "note",
          ].includes(e.kind) ||
          !text(e.notes, 5000) ||
          !e.notes.trim() ||
          (e.status !== undefined &&
            ![
              "draft",
              "sent",
              "interview",
              "offer",
              "rejected",
              "closed",
            ].includes(e.status)) ||
          (e.contactId !== undefined &&
            (!text(e.contactId, 200) || !e.contactId.trim()))
        )
          throw new Error("En händelse i ansökningshistoriken är ogiltig.");
      }
  }
  for (const c of records(d.contacts === undefined ? [] : d.contacts)) {
    if (
      !text(c.name, 200) ||
      !c.name.trim() ||
      !text(c.organization, 200) ||
      !text(c.nextAction) ||
      (c.nextActionReason !== undefined && !text(c.nextActionReason)) ||
      (c.nextActionOwner !== undefined && !text(c.nextActionOwner, 200)) ||
      (c.nextActionKind !== undefined &&
        !["task", "waiting"].includes(c.nextActionKind)) ||
      (c.nextActionId !== undefined &&
        (!text(c.nextActionId, 200) || !c.nextActionId.trim())) ||
      !date(c.followUpDate)
    )
      throw new Error("En kontakt är ogiltig.");
    for (const e of records(c.entries))
      if (!date(e.date) || !e.date || !text(e.channel, 200) || !text(e.notes))
        throw new Error("En kontaktanteckning är ogiltig.");
  }
  for (const dline of records(d.deadlines === undefined ? [] : d.deadlines)) {
    if (
      !text(dline.title, 200) ||
      !dline.title.trim() ||
      !date(dline.date) ||
      !dline.date ||
      !Number.isInteger(dline.minute) ||
      dline.minute < 0 ||
      dline.minute > 1440 ||
      !d.categories.some((c) => c.id === dline.categoryId) ||
      (dline.applicationId !== undefined && !text(dline.applicationId, 200)) ||
      !Array.isArray(dline.steps) ||
      !dline.steps.length ||
      dline.steps.length > 30
    )
      throw new Error("En deadline är ogiltig.");
    for (const s of records(dline.steps))
      if (
        !text(s.title, 200) ||
        !s.title.trim() ||
        !Number.isInteger(s.minutes) ||
        s.minutes < 5 ||
        s.minutes > 480
      )
        throw new Error("Ett delsteg är ogiltigt.");
  }
}

export function bookCareerActivity(
  data: AppData,
  activity: Activity,
): PlanningPreview {
  const week = monday(activity.date);
  const plan =
    data.weeks[week] ??
    (() => {
      const p = generateWeek(week, data).plan;
      return {
        ...p,
        activities: p.activities.filter(
          (a) =>
            usesWeekTemplate(data.settings) ||
            a.source !== "generated" ||
            a.blockType !== "flexible" ||
            a.routine,
        ),
      };
    })();
  const rules = plan.rules ?? data.settings;
  const slot = usesWeekTemplate(rules)
    ? plan.activities.find(
        (a) =>
          a.date === activity.date &&
          a.categoryId === activity.categoryId &&
          a.source === "generated" &&
          a.status === "planned" &&
          a.blockType === "flexible" &&
          !a.taskId &&
          !a.habitId &&
          !a.applicationId &&
          !a.contactId &&
          !a.careerActionId &&
          !a.deadlineId &&
          !a.routine &&
          !a.external &&
          !a.recurrenceId &&
          !a.followUpOf &&
          a.start <= activity.start &&
          a.end >= activity.end,
      )
    : undefined;
  const held = plan.activities.filter((a) => a !== slot);
  if (
    !activity.title.trim() ||
    !data.categories.some(
      (c) => c.id === activity.categoryId && c.id !== "google-calendar",
    ) ||
    !Number.isInteger(activity.end - activity.start) ||
    activity.end - activity.start < 5 ||
    activity.end - activity.start > 480 ||
    plan.activities.some((a) => a.id === activity.id) ||
    !isLocalDate(activity.date) ||
    !Number.isFinite(activity.start) ||
    !Number.isFinite(activity.end) ||
    activity.end <= activity.start ||
    !fits(activity, held, rules)
  )
    return {
      data,
      activities: [],
      errors: [
        "Passet ryms inte på den valda tiden. Välj en ledig tid inom dina planeringsregler.",
      ],
    };
  if (slot)
    for (const [start, end] of [
      [slot.start, activity.start],
      [activity.end, slot.end],
    ])
      if (end - start >= 5)
        held.push({
          ...slot,
          id: uid(),
          start,
          end,
          estimatedMinutes: end - start,
        });
  return {
    data: {
      ...data,
      weeks: {
        ...data.weeks,
        [week]: { ...plan, activities: [...held, activity] },
      },
    },
    activities: [activity],
    errors: [],
  };
}
