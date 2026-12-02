import type {
  Activity,
  ApplicationHistoryEntry,
  JobApplication,
} from "../../lib/types";
import { jobWorkspaceFixture } from "./job-workspace";
import { monday } from "../../lib/date";
import { upgradeWeeklyRoutines } from "../../lib/weekly-routines";

export function activityReportFixture() {
  const data = jobWorkspaceFixture();
  const sent = (id: string, date: string): ApplicationHistoryEntry => ({
    id,
    kind: "status",
    status: "sent",
    date,
    recordedAt: "2026-12-01T23:30:00Z",
    notes: "Ansökan skickad.",
  });
  const app = (
    id: string,
    patch: Partial<JobApplication> = {},
  ): JobApplication => ({
    id,
    role: "Utredare",
    organization: `Arbetsgivare ${id}`,
    status: "sent",
    location: "Stockholm",
    deadline: "2026-12-20",
    followUpDate: "",
    nextAction: "",
    notes: "PRIVAT ANTECKNING SOM INTE SKA EXPORTERAS",
    ...patch,
  });
  data.applications = [
    app("first", {
      status: "rejected",
      history: [
        sent("sent-first", "2026-11-01"),
        { ...sent("rejected", "2026-12-01"), status: "rejected" },
      ],
      advertisement: {
        url: "https://example.org/ad/first",
        text: "Bevara annonstexten",
      },
      interviews: [
        {
          id: "completed",
          title: "Intervju",
          date: "2026-11-19",
          start: 600,
          end: 660,
          location: "Hemlig möteslänk",
          meetingActivityId: "completed-interview",
          preparationNotes: "Privat förberedelse",
          outcomeNotes: "Privat utfall",
          completedAt: "2026-11-20T08:00:00Z",
        },
        {
          id: "planned",
          title: "Intervju",
          date: "2026-11-25",
          start: 600,
          end: 660,
          location: "",
          meetingActivityId: "planned-interview",
          preparationNotes: "",
          outcomeNotes: "",
        },
        {
          id: "skipped",
          title: "Intervju",
          date: "2026-11-26",
          start: 600,
          end: 660,
          location: "",
          meetingActivityId: "skipped-interview",
          preparationNotes: "",
          outcomeNotes: "",
          completedAt: "2026-11-26T14:00:00Z",
        },
      ],
    }),
    app("last", {
      role: "Projektledare",
      history: [
        sent("sent-last", "2026-11-30"),
        sent("sent-again", "2026-12-01"),
      ],
    }),
    app("october", { history: [sent("sent-october", "2026-10-31")] }),
    app("december", { history: [sent("sent-december", "2026-12-01")] }),
    app("unknown", {
      role: "Strateg",
      location: "",
      history: [{ ...sent("created", "2026-11-10"), kind: "created" }],
    }),
    app("draft", { status: "draft", history: [] }),
    app("duplicate", {
      history: [sent("sent-duplicate", "2026-11-01")],
      advertisement: {
        url: "https://example.org/ad/first?utm_source=other",
        text: "Dubblett",
      },
    }),
  ];
  data.contacts = [
    {
      id: "network",
      name: "Testkontakt",
      organization: "Nätverksbolaget",
      nextAction: "",
      followUpDate: "",
      entries: [
        {
          id: "call",
          date: "2026-11-05",
          channel: "Telefon",
          notes: "PRIVATA KONTAKTANTECKNINGAR",
        },
        {
          id: "note",
          date: "2026-11-06",
          channel: "Anteckning",
          notes: "Endast min notering",
        },
        {
          id: "future",
          date: "2026-12-10",
          channel: "Telefon",
          notes: "Framtida",
        },
      ],
    },
  ];
  const activity = (
    id: string,
    date: string,
    patch: Partial<Activity> = {},
  ): Activity => ({
    id,
    title: id,
    date,
    categoryId: "career",
    description: "PRIVAT BESKRIVNING",
    start: 540,
    end: 600,
    estimatedMinutes: 60,
    blockType: "flexible",
    priority: 2,
    status: "done",
    source: "manual",
    ...patch,
  });
  data.weeks = {
    "2026-11-02": {
      week: "2026-11-02",
      generatedAt: "2026-11-01T10:00:00Z",
      activities: [
        activity("completed-interview", "2026-11-19", {
          applicationId: "first",
        }),
        activity("planned-interview", "2026-11-25", {
          status: "planned",
          applicationId: "first",
        }),
        activity("skipped-interview", "2026-11-26", {
          status: "skipped",
          applicationId: "first",
        }),
        activity("learning", "2026-11-12", {
          title: "Kurs i projektledning",
          categoryId: "learning",
        }),
        activity("planned-learning", "2026-11-13", {
          status: "planned",
          categoryId: "learning",
        }),
        activity("search", "2026-11-22", {
          title: "Granska relevanta annonser",
        }),
        activity("skipped-search", "2026-11-23", { status: "skipped" }),
        activity("health", "2026-11-15", {
          categoryId: "health",
          title: "Privat träning",
        }),
        activity("routine", "2026-11-16", { routine: "week-start" }),
        activity("duplicate-call", "2026-11-05", {
          contactId: "network",
          categoryId: "networking",
        }),
        activity("duplicate-application", "2026-11-01", {
          applicationId: "first",
        }),
        activity("future-learning", "2026-12-10", { categoryId: "learning" }),
        activity("duplicate-action", "2026-11-24", {
          careerActionId: "followup",
        }),
      ],
    },
  };
  data.careerActions = [
    {
      id: "followup",
      title: "Kontakta en ny arbetsgivare",
      date: "2026-12-10",
      owner: "Jag",
      reason: "Privat anledning",
      status: "done",
      applicationId: "first",
      updates: [
        {
          id: "fulfilled",
          date: "2026-11-23",
          kind: "fulfilled",
          note: "Privat uppföljning",
        },
      ],
    },
  ];
  const activities = Object.values(data.weeks).flatMap(
    (plan) => plan.activities,
  );
  data.weeks = {};
  for (const activity of activities) {
    const week = monday(activity.date);
    data.weeks[week] ??= {
      week,
      generatedAt: "2026-11-01T10:00:00Z",
      activities: [],
    };
    data.weeks[week].activities.push(activity);
  }
  data.weeks["2026-11-30"] ??= {
    week: "2026-11-30",
    generatedAt: "2026-12-01T10:00:00Z",
    activities: [],
  };
  return upgradeWeeklyRoutines(data, "2026-12-02");
}
