"use client";
import { orderedCategories, categoryLabel } from "@/lib/presentation";
import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Plus,
  Settings2,
  Sparkles,
  Target,
  X,
  BookOpen,
  Users,
  AlertCircle,
  ShieldCheck,
  Printer,
  MoreHorizontal,
  ListFilter,
  Undo2,
} from "lucide-react";
import type {
  Activity,
  DailyFocus,
  DailyCheckIn,
  AppData,
  Category,
  Goal,
  RecurringActivity,
  Settings,
  Task,
  WeekPlan,
} from "@/lib/types";
import { createData } from "@/lib/defaults";
import {
  addDays,
  hours,
  initialDay,
  monday,
  time,
  today,
  uid,
  weekLabel,
  weekNumber,
  weekday,
  planningBoundary,
} from "@/lib/date";
import {
  assessWeek,
  categoryMinutes,
  generateWeek,
  validateMove,
  validatePlan,
  plannedDays,
  visibleDays,
} from "@/lib/planner";
import { downloadData, loadLocal } from "@/lib/storage";
import { useWorkspaceStorage } from "@/lib/use-workspace-storage";
import { StorageStatus, syncLabel } from "./storage-status";
import { supabase, cloudTransport } from "@/lib/supabase";
import { appPath } from "@/lib/app-path";
import { ScheduleImport } from "./schedule-import";
import {
  verifyScheduleImport,
  type ScheduleImportPreview,
  type ScheduleImportProof,
} from "@/lib/schedule-import";
import { isLocalDate } from "@/lib/google-time";
import { bookDeadlineWork } from "@/lib/deadline-scheduling";
import { DailyCheckInModal } from "./daily-check-in";
import {
  saveDailyCheckIn,
  removeDailyCheckIn,
  dailyFocusStep,
  currentDailyFocus,
} from "@/lib/daily-check-in";
import { DailyStart, GentleDayModal } from "./daily-start";
import { DayFocus } from "./day-focus";
import { Calendar } from "./calendar";
import { PlanningShortcuts } from "./planning-shortcuts";
import {
  PlanningQueue,
  TaskResolution,
  PlanNotices,
  ReplacedScheduleActivities,
} from "./week-flow";
import { decideTask, reviewWeek } from "@/lib/task-workflow";
import { workBookings } from "@/lib/weekly-work";
import { WeeklyGoals, WeeklyWorkPlanner } from "./weekly-work";
import { HabitTracker, HabitForm } from "./habit-tracker";
import {
  toggleHabit,
  saveHabit,
  pauseHabit,
  type HabitDraft,
} from "@/lib/habits";

import { StudioHeader, StudioTaskForm, StudioWeek } from "./studio-week";
import { WeekExtras } from "./week-extras";
import { swapActivities } from "@/lib/activity-swap";
import { ActivityEditor } from "./activity-editor";
import { GoalsView, GoalForm } from "./goals";
import { SettingsView } from "./settings";
import { ReflectionView } from "./reflection";
import { Account } from "./account";
import { Modal } from "./modal";
import { AppInstallButton, useStandaloneMode } from "./app-install";
import { ResetPlanningModal } from "./reset-planning";
import { resetPlanning } from "@/lib/reset-planning";
import { initializePersonalSchedule } from "@/lib/initialize-personal-schedule";
import {
  applyActivityExclusions,
  linkedInSeriesCounts,
} from "@/lib/activity-exclusions";
import {
  weekendStartsOn,
  reviewCheckLabel,
  startCheckLabel,
  templateBlocks,
  usesWeekTemplate,
} from "@/lib/week-template";
import { upgradeWeeklyRoutines } from "@/lib/weekly-routines";
import { addMondayGoals } from "@/lib/monday-goals";
import { WeeklyRoutineModal } from "./weekly-routine";
import { StartupTransition } from "./loading-screen";
import { bookingConstraints, replanAfterBookings } from "@/lib/auto-planning";
import { EditorialSidebar, CategoryFilter } from "./riso";
import { PlannerMasthead, WorkspaceTools, BackCoverInfo } from "./punk";
import { GoogleCalendarModal } from "./google-calendar";
import { useGoogleCalendar } from "@/lib/use-google-calendar";
import { useIcalCalendar } from "@/lib/use-ical-calendar";
import { applyCalendarCategoryRules } from "@/lib/calendar-categories";
import {
  previewGoogleImport,
  removeGoogleImports,
  categorizeGoogleEvent,
  type GoogleCategoryChoices,
  type GoogleSnapshot,
} from "@/lib/google-calendar";
import { CareerView, BookingForm } from "./career";
import { JobSearchSession, JobSessionLauncher } from "./job-search-session";
import {
  jobSearchSessions,
  type JobSessionRef,
} from "@/lib/job-search-sessions";
import { saveInterviewNotes } from "@/lib/application-interviews";
import { careerActions, type TrackedAction } from "@/lib/career-actions";
import { resolveCareerTask } from "@/lib/career-task-resolution";
import { followUps, type FollowUp } from "@/lib/follow-up";
type View =
  "planner" | "goals" | "reflection" | "settings" | "career" | "network";
const NAV = [
  { id: "planner", label: "Vecka", icon: CalendarDays },
  { id: "career", label: "Jobb", icon: BookOpen },
  { id: "network", label: "Nätverk", icon: Users },
  { id: "goals", label: "Mål & uppgifter", icon: Target },
  { id: "reflection", label: "Veckoreflektion", icon: BookOpen },
  { id: "settings", label: "Inställningar", icon: Settings2 },
] as const;
const APP_NAV_LABELS: Record<View, string> = {
  planner: "Vecka",
  goals: "Mål",
  reflection: "Reflektion",
  settings: "Inställningar",
  career: "Jobb",
  network: "Nätverk",
};
function linkedPlan(plan: WeekPlan, goals: Goal[], preserved: Activity[] = []) {
  return {
    ...plan,
    activities: plan.activities.map((a) =>
      a.goalId ||
      a.status !== "planned" ||
      a.source !== "generated" ||
      preserved.includes(a)
        ? a
        : {
            ...a,
            goalId: goals.find(
              (g) => g.categoryId === a.categoryId && g.week === plan.week,
            )?.id,
          },
    ),
  };
}
function newWorkspace() {
  return initializePersonalSchedule(createData());
}
export function Workspace({
  initialScheduleImport = false,
}: { initialScheduleImport?: boolean } = {}) {
  const standalone = useStandaloneMode();
  const {
    data,
    setData,
    undo,
    undoLabel,
    user,
    authReady,
    authError,
    configured,
    cloud,
    retry,
    syncNow,
    logout,
    setEditing,
    chooseInitial,
    resolveConflict,
    storageError,
    blockedSave,
    setBlockedSave,
  } = useWorkspaceStorage(newWorkspace);
  const [resolutionTaskId, setResolutionTaskId] = useState<string | null>(null);
  const [workPlanning, setWorkPlanning] = useState<{
    taskId?: string;
    habitId?: string;
    returnCheck?: string;
  } | null>(null);
  const [checkInDate, setCheckInDate] = useState<string | null>(null);
  const [gentleOpen, setGentleOpen] = useState(false);
  const [habitEditing, setHabitEditing] = useState(false);
  const [careerEditing, setCareerEditing] = useState(false);
  const [jobSessionEditing, setJobSessionEditing] = useState<{
    target?: JobSessionRef;
  } | null>(null);
  const [newHabit, setNewHabit] = useState<HabitDraft | null>(null);
  const [queueAction, setQueueAction] = useState<
    (TrackedAction & { minutes?: number }) | null
  >(null);
  const [resolutionCareerId, setResolutionCareerId] = useState<string | null>(
    null,
  );
  const [studioTaskDate, setStudioTaskDate] = useState<string | null>(null);
  const [careerEntry, setCareerEntry] = useState<{
    id: string;
    session?: JobSessionRef;
    tab?: "actions" | "watch" | "shortlist";
    record?: {
      kind: "application" | "contact";
      id: string;
      instruction: string;
    };
  } | null>(null);
  const [calendarMode, setCalendarMode] = useState<"week" | "day">("week");
  const [weekendOpen, setWeekendOpen] = useState(false);
  const [week, setWeek] = useState(monday(today())),
    [view, setView] = useState<View>("planner");
  const [scheduleImportOpen, setScheduleImportOpen] = useState(
    initialScheduleImport,
  );
  const [daySelection, setDaySelection] = useState<{
    week: string;
    day: number;
  } | null>(null);
  const [categoryFilter, setCategoryFilter] = useState("all"),
    [mobile, setMobile] = useState(false),
    [mobileFiltersOpen, setMobileFiltersOpen] = useState(false),
    [editor, setEditor] = useState<{
      activity?: Activity;
      date: string;
      start?: number;
      end?: number;
      followUp?: { source: Activity; week: string; minutes: number };
    } | null>(null),
    [newGoal, setNewGoal] = useState(false),
    [generator, setGenerator] = useState(false),
    [automaticDraft, setAutomaticDraft] = useState(true),
    [account, setAccount] = useState(false),
    [help, setHelp] = useState(false),
    [googleOpen, setGoogleOpen] = useState(false),
    [resetOpen, setResetOpen] = useState(false),
    [routineId, setRoutineId] = useState<string | null>(null),
    [notice, setNotice] = useState(""),
    [undoVersion, setUndoVersion] = useState(0);
  const google = useGoogleCalendar(
    configured ? (user?.id ?? "signed-out") : "local",
  );
  const autoImportIcal = useCallback(
    (snapshot: GoogleSnapshot) => {
      setData(
        (current) =>
          current?.icalCalendar?.autoRefresh &&
          current.icalCalendar.calendarId === snapshot.calendarIds[0]
            ? previewGoogleImport(
                current,
                snapshot,
                Boolean(current.settings.autoPlanning),
              ).data
            : current,
        { history: false },
      );
    },
    [setData],
  );
  const ical = useIcalCalendar({
    userId: user?.id,
    week,
    calendarId: data?.icalCalendar?.calendarId,
    automatic: Boolean(data?.icalCalendar?.autoRefresh),
    paused:
      cloud.phase !== "synced" ||
      Boolean(
        scheduleImportOpen ||
        editor ||
        newGoal ||
        checkInDate ||
        gentleOpen ||
        newHabit ||
        queueAction ||
        resolutionCareerId ||
        generator ||
        googleOpen ||
        resetOpen ||
        routineId ||
        account ||
        view === "settings" ||
        careerEditing ||
        jobSessionEditing ||
        habitEditing ||
        workPlanning ||
        resolutionTaskId,
      ),
    onSnapshot: autoImportIcal,
  });
  const notify = useCallback((message: string) => setNotice(message), []);
  const [startupError, setStartupError] = useState("");
  const verifyImport = useCallback(
    async (proof: ScheduleImportProof) => {
      await Promise.resolve();
      const saved =
        configured && user
          ? (await cloudTransport(user.id).load())?.data
          : loadLocal(localStorage);
      if (!saved)
        throw new Error(
          "Den sparade planen kunde inte läsas tillbaka efter importen.",
        );
      verifyScheduleImport(saved, proof);
    },
    [configured, user?.id],
  );
  useEffect(() => {
    if (
      !data ||
      scheduleImportOpen ||
      (configured && ["loading", "migration"].includes(cloud.phase))
    )
      return;
    let removedBookings = 0,
      removedRules = 0;
    setData(
      (current) => {
        if (!current) return current;
        const before = linkedInSeriesCounts(current);
        removedBookings = before.bookings;
        removedRules = before.rules;
        try {
          const next =
            !configured ||
            cloud.phase === "synced" ||
            (current.personalScheduleVersion === 2 &&
              ["pending", "saving"].includes(cloud.phase))
              ? upgradeWeeklyRoutines(initializePersonalSchedule(current))
              : applyActivityExclusions(current);
          setStartupError("");
          return next;
        } catch (error) {
          setStartupError(
            error instanceof Error
              ? error.message
              : "Veckoplanen kunde inte uppdateras.",
          );
          return current;
        }
      },
      {
        history: false,
      },
    );
    if (removedBookings || removedRules)
      notify(
        `Tog bort ${removedBookings} LinkedIn-bokningar och ${removedRules} återkommande regler från alla dagar.`,
      );
  }, [data, configured, cloud.phase, setData, notify, scheduleImportOpen]);
  const undoAvailable = Boolean(
    undoLabel &&
    !editor &&
    !jobSessionEditing &&
    !scheduleImportOpen &&
    !generator &&
    !newGoal &&
    !checkInDate &&
    !gentleOpen &&
    !newHabit &&
    !queueAction &&
    !resolutionCareerId &&
    !studioTaskDate &&
    !habitEditing &&
    !workPlanning &&
    !resolutionTaskId &&
    !account &&
    !googleOpen &&
    !resetOpen &&
    !routineId &&
    !help,
  );
  const performUndo = useCallback(() => {
    if (undo()) {
      setUndoVersion((value) => value + 1);
      setNotice("Den senaste ändringen har ångrats.");
    }
  }, [undo]);
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      const element = event.target as HTMLElement | null;
      if (
        !undoAvailable ||
        (!event.ctrlKey && !event.metaKey) ||
        event.altKey ||
        event.shiftKey ||
        event.key.toLowerCase() !== "z" ||
        element?.closest("input,textarea,select,[contenteditable=true]")
      )
        return;
      event.preventDefault();
      performUndo();
    };
    document.addEventListener("keydown", keydown);
    return () => document.removeEventListener("keydown", keydown);
  }, [performUndo, undoAvailable]);
  useEffect(() => {
    const query = window.matchMedia(
      standalone ? "(max-width: 950px)" : "(max-width: 700px)",
    );
    const update = () => {
      setMobile(query.matches);
      document.documentElement.dataset.layout = query.matches
        ? "daily"
        : "weekly";
    };
    update();
    query.addEventListener("change", update);
    return () => {
      query.removeEventListener("change", update);
      document.documentElement.removeAttribute("data-layout");
    };
  }, [standalone]);
  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => setNotice(""), 6000);
    return () => clearTimeout(id);
  }, [notice]);
  useEffect(() => {
    setEditor(null);
    setNewGoal(false);
    setGentleOpen(false);
    setNewHabit(null);
    setQueueAction(null);
    setResolutionCareerId(null);
    setStudioTaskDate(null);
    setWorkPlanning(null);
    setResolutionTaskId(null);
    setGenerator(false);
    setAccount(false);
    setHelp(false);
    setGoogleOpen(false);
    setResetOpen(false);
    setRoutineId(null);
    setWorkPlanning(null);
    setNotice("");
    setView("planner");
    const selected = new URLSearchParams(window.location.search).get("week");
    setWeek(
      selected && isLocalDate(selected) && monday(selected) === selected
        ? selected
        : monday(today()),
    );
    setDaySelection(null);
  }, [user?.id]);
  useLayoutEffect(() => {
    setEditing(
      Boolean(
        scheduleImportOpen ||
        editor ||
        newGoal ||
        checkInDate ||
        gentleOpen ||
        newHabit ||
        queueAction ||
        resolutionCareerId ||
        studioTaskDate ||
        generator ||
        googleOpen ||
        resetOpen ||
        routineId ||
        view === "settings" ||
        careerEditing ||
        habitEditing ||
        workPlanning ||
        resolutionTaskId,
      ),
    );
    return () => setEditing(false);
  }, [
    scheduleImportOpen,
    editor,
    newGoal,
    checkInDate,
    gentleOpen,
    newHabit,
    queueAction,
    resolutionCareerId,
    studioTaskDate,
    generator,
    googleOpen,
    resetOpen,
    routineId,
    view,
    careerEditing,
    jobSessionEditing,
    habitEditing,
    workPlanning,
    resolutionTaskId,
    setEditing,
  ]);
  const navigate = (v: View) => {
    setView(v);
    requestAnimationFrame(() =>
      window.scrollTo({ top: 0, behavior: "instant" }),
    );
  };
  const startJobSession = (applicationId: string, target: JobSessionRef) => {
    if (
      !data?.applications?.some(
        (job) => job.id === applicationId && job.status === "draft",
      )
    ) {
      notify("Jobbet är redan hanterat. Välj ett annat jobb för passet.");
      return;
    }
    setCareerEntry({
      id: `session:${target.week}:${target.activityId}:${applicationId}`,
      session: target,
      record: {
        kind: "application",
        id: applicationId,
        instruction: "Fortsätt med nästa steg för jobbet i ditt valda pass.",
      },
    });
    navigate("career");
  };
  const startDailyFocus = (focus: DailyFocus) => {
    if (!data) return;
    if (focus.kind === "application" || focus.kind === "contact") {
      setCareerEntry({
        id: `${focus.kind}:${focus.id}`,
        ...(focus.kind === "application"
          ? {
              session: jobSearchSessions(data).find(
                (session) =>
                  session.activity.date === today() &&
                  session.activity.jobApplicationIds?.includes(focus.id),
              ),
            }
          : {}),
        record: {
          kind: focus.kind,
          id: focus.id,
          instruction: dailyFocusStep(focus, data),
        },
      });
      navigate(focus.kind === "application" ? "career" : "network");
    } else if (focus.kind === "task") {
      const booked = Object.values(data.weeks)
        .flatMap((w) => w.activities)
        .find(
          (a) =>
            a.taskId === focus.id &&
            a.date === today() &&
            a.status === "planned" &&
            a.end > planningBoundary().minute,
        );
      if (booked) editInWeek(monday(booked.date), booked);
      else setWorkPlanning({ taskId: focus.id });
    } else if (focus.kind === "activity") {
      const booked = Object.values(data.weeks)
        .flatMap((w) => w.activities)
        .find((a) => a.id === focus.id && a.date === today());
      if (booked) editInWeek(monday(booked.date), booked);
    }
  };
  const updateDailyTodos = (
    value: DailyCheckIn,
    start: boolean,
    date: string,
  ) => {
    if (today() !== date)
      return "Dagen har ändrats. Stäng och öppna dagens lista igen.";
    let error: string | undefined;
    let focusToStart: DailyFocus | undefined;
    setData(
      (current) => {
        if (!current) {
          error = "Planen kunde inte läsas.";
          return current;
        }
        try {
          const next = saveDailyCheckIn(current, date, value);
          if (start)
            focusToStart = currentDailyFocus(next, next.dailyCheckIns![date]);
          return next;
        } catch (reason) {
          error =
            reason instanceof Error
              ? reason.message
              : "Listan kunde inte sparas.";
          return current;
        }
      },
      { undoLabel: "dagens att göra" },
    );
    if (!error && start && focusToStart) {
      setCheckInDate(null);
      startDailyFocus(focusToStart);
    }
    return error;
  };
  const navigateAndReveal = (v: View, target: string) => {
    navigate(v);
    requestAnimationFrame(() => {
      const section = document.getElementById(target);
      section?.scrollIntoView({ block: "start", behavior: "instant" });
      section?.focus({ preventScroll: true });
    });
  };
  function changeWeek(w: string) {
    setRoutineId(null);
    setWeek(w);
    setDaySelection(null);
    setData(
      (d) => {
        if (!d || d.weeks[w]) return d;
        return {
          ...d,
          weeks: {
            ...d.weeks,
            [w]: linkedPlan(
              generateWeek(
                w,
                d,
                undefined,
                d.settings.autoPlanning
                  ? { notBefore: planningBoundary() }
                  : {},
              ).plan,
              d.goals,
            ),
          },
        };
      },
      { history: false },
    );
  }
  function updatePlan(plan: WeekPlan) {
    setData(
      (d) => (d ? { ...d, weeks: { ...d.weeks, [plan.week]: plan } } : d),
      { undoLabel: "passstatus" },
    );
  }
  function goHome() {
    changeWeek(monday(today()));
    setCalendarMode("week");
    setDaySelection(null);
    setWeekendOpen(false);
    window.history.replaceState(window.history.state, "", appPath("/"));
    navigate("planner");
  }
  if (configured && authReady && !user)
    return (
      <StartupTransition>
        <main className="cloud-gate">
          {authError && <p role="alert">{authError}</p>}
          <Account
            data={null}
            user={null}
            state={cloud}
            onSync={retry}
            onLogout={logout}
            onClose={() => {}}
            embedded
          />
        </main>
      </StartupTransition>
    );
  if (configured && cloud.phase === "migration" && data)
    return (
      <StartupTransition>
        <main className="cloud-gate">
          <section className="cloud-auth">
            <h1>Flytta planen till molnet</h1>
            {notice && <p role="alert">{notice}</p>}
            <p>
              Ingen molnplan finns på det här kontot. På den här enheten finns
              en lokal plan med {Object.keys(data.weeks).length} sparade veckor.
              Välj om den ska flyttas till kontot.
            </p>
            <button
              className="button primary"
              onClick={() => chooseInitial(true)}
            >
              Flytta min lokala plan till molnet
            </button>
            <button
              className="button secondary"
              onClick={() => downloadData(data)}
            >
              Exportera den lokala planen
            </button>
            <button
              className="text-button"
              onClick={() => chooseInitial(false)}
            >
              Skapa en ny molnplan
            </button>
            <button
              className="text-button"
              onClick={() => {
                void logout().catch((error) =>
                  notify(
                    error instanceof Error
                      ? error.message
                      : "Utloggningen misslyckades.",
                  ),
                );
              }}
            >
              Logga ut
            </button>
          </section>
        </main>
      </StartupTransition>
    );
  if (!data || (configured && (cloud.phase === "loading" || !authReady)))
    return (
      <StartupTransition
        loading
        failed={Boolean(configured && cloud.error)}
        message={
          configured && cloud.error
            ? "Planen kunde inte hämtas."
            : configured
              ? "Hämtar molnplanen…"
              : "Laddar veckoplanen…"
        }
        recovery={
          configured &&
          cloud.error && (
            <div className="stack">
              <p role="alert">{cloud.error}</p>
              <button className="button primary" onClick={retry}>
                Försök igen
              </button>
              <button
                className="text-button"
                onClick={() => {
                  void supabase!.auth.signOut();
                }}
              >
                Logga ut
              </button>
            </div>
          )
        }
      />
    );
  const plan =
      data.weeks[week] ??
      generateWeek(
        week,
        data,
        undefined,
        data.settings.autoPlanning ? { notBefore: planningBoundary() } : {},
      ).plan,
    activities = plan.activities,
    conflicts = assessWeek(plan, data);
  const focus =
    activities.find(
      (a) =>
        a.status === "planned" && a.blockType !== "locked" && a.date >= today(),
    ) ??
    activities.find((a) => a.status === "planned" && a.blockType !== "locked");
  const goals = data.goals.filter((g) => g.week === week);
  const requestedRoutine =
    routineId === "check:week-start"
      ? "week-start"
      : routineId === "check:week-review"
        ? "week-review"
        : undefined;
  const routineActivity: Activity | undefined =
    activities.find((a) =>
      requestedRoutine
        ? a.routine === requestedRoutine
        : a.id === routineId && a.routine,
    ) ??
    (requestedRoutine
      ? {
          id: `check:${requestedRoutine}`,
          routine: requestedRoutine,
          title:
            requestedRoutine === "week-start"
              ? "Veckostart"
              : "Veckoavstämning",
          date: addDays(
            week,
            requestedRoutine === "week-start"
              ? 0
              : usesWeekTemplate(plan.rules ?? data.settings)
                ? 3
                : 4,
          ),
          start: usesWeekTemplate(plan.rules ?? data.settings)
            ? requestedRoutine === "week-start"
              ? 510
              : 780
            : data.settings.start,
          end: usesWeekTemplate(plan.rules ?? data.settings)
            ? requestedRoutine === "week-start"
              ? 540
              : 810
            : data.settings.start +
              (requestedRoutine === "week-start" ? 15 : 30),
          estimatedMinutes: usesWeekTemplate(plan.rules ?? data.settings)
            ? 30
            : requestedRoutine === "week-start"
              ? 15
              : 30,
          categoryId: "weekly-planning",
          blockType: "locked",
          status: "planned",
          source: "manual",
          priority: 5,
          description: "",
          ...(() => {
            const block = templateBlocks(plan.rules ?? data.settings).find(
              (b) => b.routine === requestedRoutine,
            );
            return usesWeekTemplate(plan.rules ?? data.settings) && block
              ? {
                  date: addDays(week, block.day),
                  start: block.start,
                  end: block.end,
                  estimatedMinutes: block.end - block.start,
                }
              : {};
          })(),
        }
      : undefined);
  function setActivityStatus(activity: Activity, status: Activity["status"]) {
    updatePlan({
      ...plan,
      activities: activities.map((a) =>
        a.id === activity.id ? { ...a, status } : a,
      ),
    });
    if (
      status === "done" &&
      activity.status !== "done" &&
      activity.taskId &&
      data!.tasks.some((t) => t.id === activity.taskId && !t.done)
    )
      setResolutionTaskId(activity.taskId);
    else if (
      status === "done" &&
      activity.status !== "done" &&
      activity.careerActionId
    )
      setResolutionCareerId(activity.careerActionId);
  }
  const openActivity = (a: Activity) =>
    a.routine ? setRoutineId(a.id) : setEditor({ activity: a, date: a.date });
  const currentWeek = week === monday(today());
  const weekData = {
    ...data,
    settings: {
      ...(plan.rules ?? data.settings),
      autoPlanning: data.settings.autoPlanning,
      excludedActivityTitles: data.settings.excludedActivityTitles,
    },
  };
  const days = mobile
    ? [0, 1, 2, 3, 4, 5, 6]
    : visibleDays(weekData.settings, activities);
  const activeDay =
    daySelection?.week === week && days.includes(daySelection.day)
      ? daySelection.day
      : mobile && currentWeek
        ? weekday(today())
        : initialDay(week, days);
  const filterActivities = mobile
    ? activities.filter((a) => a.date === addDays(week, activeDay))
    : activities;
  const selectDay = (day: number) => {
    setDaySelection({ week, day });
    if (day >= weekendStartsOn(weekData.settings)) setWeekendOpen(true);
  };
  function editInWeek(targetWeek: string, activity: Activity) {
    changeWeek(targetWeek);
    setDaySelection({
      week: targetWeek,
      day: weekday(activity.date),
    });
    setEditor({ activity, date: activity.date });
  }
  function reschedule(item: FollowUp) {
    const settings = weekData.settings;
    let slot: { date: string; start: number } | undefined;
    // Suggest a real free slot without moving or deleting existing passes.
    for (const day of plannedDays(settings)) {
      const date = addDays(week, day);
      if (date < item.activity.date) continue;
      for (
        let start = settings.start;
        start + item.remaining <= settings.end;
        start += 5
      ) {
        const candidate = {
          ...item.activity,
          id: "followup-draft",
          date,
          start,
          end: start + item.remaining,
          source: "manual" as const,
          blockType: "flexible" as const,
        };
        if (
          !validatePlan([...activities, candidate], settings).some(
            (c) => c.severity === "error",
          )
        ) {
          slot = { date, start };
          break;
        }
      }
      if (slot) break;
    }
    setEditor({
      date: slot?.date ?? addDays(week, activeDay),
      start: slot?.start ?? settings.start,
      followUp: {
        source: item.activity,
        week: item.week,
        minutes: item.remaining,
      },
    });
    if (!slot)
      notify(
        "Ingen ledig sammanhängande tid i veckan. Frigör tid i kalendern eller välj en annan vecka innan du bokar om.",
      );
  }
  const toggleTask = (id: string) =>
    setData((d) =>
      d
        ? {
            ...d,
            tasks: d.tasks.map((t) =>
              t.id === id
                ? {
                    ...t,
                    done: !t.done,
                    state: "open" as const,
                    needsPlanning: false,
                    waitingFor: undefined,
                    reviewOn: undefined,
                  }
                : t,
            ),
          }
        : d,
    );
  function swap(firstId: string, secondId: string) {
    let error: string | undefined;
    setData(
      (current) => {
        if (!current) {
          error = "Planen kunde inte läsas.";
          return current;
        }
        const result = swapActivities(current, week, firstId, secondId);
        error = result.error;
        return result.data;
      },
      { undoLabel: "platsbyte av två pass" },
    );
    if (error) notify(error);
    else {
      setEditor(null);
      notify("Passen har bytt plats. Övriga bokningar är bevarade.");
    }
    return error;
  }
  function move(a: Activity, date: string, start: number) {
    const current = data!;
    const moved = {
      ...a,
      date,
      start,
      end: start + a.end - a.start,
      source: "manual" as const,
    };
    const error = validateMove(
      a,
      moved,
      bookingConstraints(activities, weekData),
      weekData.settings,
      data!.categories,
    );
    if (error) {
      notify(error);
      return;
    }
    const next = replanAfterBookings(
      {
        ...current,
        weeks: {
          ...current.weeks,
          [week]: {
            ...plan,
            activities: activities.map((item) =>
              item.id === a.id ? moved : item,
            ),
          },
        },
      },
      [week],
    );
    const conflict = validatePlan(
      next.weeks[week].activities,
      weekData.settings,
    ).find((issue) => issue.severity === "error" && issue.id.includes(a.id));
    if (conflict) {
      notify(conflict.message);
      return;
    }
    setData(next, { undoLabel: "flytt av pass" });
    notify("Aktiviteten har flyttats.");
  }
  function saveActivity(
    a: Activity,
    recurrence?: RecurringActivity,
    removeRecurrence?: boolean,
  ) {
    const current = data!;
    if (editor?.activity?.external) {
      notify("Ändra Google-händelsens datum och tid i Google Kalender.");
      return;
    }
    if (editor?.followUp) {
      const item = followUps(current).find(
        (item) =>
          item.week === editor.followUp!.week &&
          item.activity.id === editor.followUp!.source.id,
      );
      if (
        !item ||
        item.remaining <= 0 ||
        a.categoryId !== item.activity.categoryId
      ) {
        notify(
          "Ombokningen kunde inte sparas. Kontrollera ursprungspassets status och välj samma område.",
        );
        return;
      }
    }
    let weeks = { ...current.weeks };
    const original = editor?.activity;
    // A series change updates future, uncompleted occurrences, and validates every affected week atomically.
    if (original?.recurrenceId && (recurrence || removeRecurrence))
      for (const [key, wp] of Object.entries(weeks)) {
        weeks[key] = {
          ...wp,
          activities: wp.activities.map((old) =>
            old.recurrenceId === original.recurrenceId &&
            old.id !== a.id &&
            old.date >= a.date &&
            old.status === "planned"
              ? recurrence
                ? {
                    ...old,
                    title: recurrence.title,
                    description: recurrence.description,
                    start: recurrence.start,
                    end: recurrence.end,
                    blockType: recurrence.blockType,
                    categoryId: recurrence.categoryId,
                    priority: recurrence.priority,
                    estimatedMinutes: recurrence.estimatedMinutes,
                    goalId: recurrence.goalId,
                    taskId: recurrence.taskId,
                    habitId: recurrence.habitId,
                  }
                : { ...old, recurrenceId: undefined, source: "manual" as const }
              : old,
          ),
        };
      }
    weeks[week] = {
      ...(weeks[week] ?? plan),
      activities: [
        ...(weeks[week]?.activities ?? activities).filter(
          (old) => old.id !== a.id,
        ),
        a,
      ],
    };
    const changedWeeks = Object.keys(weeks).filter(
      (key) =>
        JSON.stringify(weeks[key]) !== JSON.stringify(current.weeks[key]) ||
        (Boolean(recurrence || removeRecurrence) && key >= week),
    );
    const recurring = current.recurring.filter(
      (r) =>
        r.id !== recurrence?.id &&
        !(removeRecurrence && r.id === original?.recurrenceId),
    );
    if (recurrence) recurring.push(recurrence);
    const replanned = replanAfterBookings(
      { ...current, weeks, recurring },
      changedWeeks,
    );
    weeks = replanned.weeks;
    for (const wp of Object.values(weeks)) {
      if (
        wp.week !== week &&
        JSON.stringify(wp) === JSON.stringify(current.weeks[wp.week])
      )
        continue;
      const errors = validatePlan(
        wp.activities,
        wp.rules ?? current.settings,
      ).filter((c) => c.severity === "error");
      const before = current.weeks[wp.week];
      const previousErrors = new Set(
        validatePlan(
          before?.activities ?? [],
          before?.rules ?? current.settings,
        )
          .filter((c) => c.severity === "error")
          .map((c) => c.id),
      );
      const changed = wp.activities
        .filter(
          (a) =>
            JSON.stringify(a) !==
            JSON.stringify(before?.activities.find((old) => old.id === a.id)),
        )
        .map((a) => a.id);
      const relevant = errors.filter(
        (c) =>
          !previousErrors.has(c.id) || changed.some((id) => c.id.includes(id)),
      );
      if (relevant.length && wp.week >= week) {
        notify(`Ändringen kunde inte sparas: ${relevant[0].message}`);
        return;
      }
    }
    setData({ ...current, weeks, recurring }, { undoLabel: "sparat pass" });
    setEditor(null);
    if (
      a.taskId &&
      a.status === "done" &&
      original?.status !== "done" &&
      current.tasks.some((t) => t.id === a.taskId && !t.done)
    )
      setResolutionTaskId(a.taskId);
    else if (
      a.status === "done" &&
      original?.status !== "done" &&
      a.careerActionId
    )
      setResolutionCareerId(a.careerActionId);
    notify(
      recurrence
        ? "Passet och veckoregeln är sparade. Nya tillfällen läggs in när en vecka genereras."
        : "Passet är sparat.",
    );
  }
  function deleteActivity(id: string, series: boolean) {
    const a = activities.find((a) => a.id === id);
    if (!a) return;
    if (a.external) {
      notify("Ta bort händelsen i Google Kalender och uppdatera importen.");
      return;
    }
    let weeks = { ...data!.weeks };
    if (series && a.recurrenceId) {
      for (const [w, p] of Object.entries(weeks))
        weeks[w] = {
          ...p,
          activities: p.activities.filter(
            (item) =>
              item.recurrenceId !== a.recurrenceId ||
              item.date < a.date ||
              item.status !== "planned",
          ),
        };
    } else
      weeks[week] = {
        ...plan,
        activities: activities.filter((a) => a.id !== id),
      };
    const changedWeeks = Object.keys(weeks).filter(
      (key) => JSON.stringify(weeks[key]) !== JSON.stringify(data!.weeks[key]),
    );
    const next = {
      ...data!,
      weeks,
      recurring: series
        ? data!.recurring.filter((r) => r.id !== a.recurrenceId)
        : data!.recurring,
    };
    setData(
      a.source !== "generated" ? replanAfterBookings(next, changedWeeks) : next,
      { undoLabel: "borttagning av pass" },
    );
    setEditor(null);
    notify(
      series
        ? "Framtida planerade tillfällen och regeln är borttagna."
        : "Aktiviteten är borttagen.",
    );
  }
  function applySettings(
    settings: Settings,
    categories: Category[],
    name: string,
  ) {
    const next = { ...data!, settings, categories, profile: { name } },
      result = generateWeek(
        week,
        next,
        plan,
        settings.autoPlanning || data!.settings.autoPlanning
          ? { notBefore: planningBoundary() }
          : {},
      );
    const error = result.conflicts.find((c) => c.severity === "error");
    if (error) {
      notify(
        `Veckan kunde inte ändras: ${error.message} Redigera berört pass först.`,
      );
      return;
    }
    next.weeks = {
      ...next.weeks,
      [week]: linkedPlan(
        result.plan,
        next.goals,
        settings.autoPlanning || data!.settings.autoPlanning
          ? plan.activities
          : [],
      ),
    };
    setData(next, { undoLabel: "planeringsinställningar" });
    navigate("planner");
    notify(
      result.conflicts.length
        ? "Inställningarna är sparade. Se planeringsförslagen för det som inte ryms."
        : "Veckoplanen är uppdaterad.",
    );
  }
  function replaceData(imported: AppData) {
    setBlockedSave(false);
    setDaySelection(null);
    setData(imported, {
      history: !blockedSave,
      undoLabel: "inläst säkerhetskopia",
    });
    const w = Object.keys(imported.weeks).sort().at(-1);
    if (w) setWeek(w);
    setView("planner");
    notify("Planen har lästs in.");
  }
  function importSchedule(preview: ScheduleImportPreview) {
    if (
      blockedSave ||
      (configured && ["loading", "migration", "conflict"].includes(cloud.phase))
    )
      return "Lös lagringen eller synkroniseringen innan du importerar schemat.";
    let changed = false;
    setData(
      (current) => {
        if (
          !current ||
          JSON.stringify(current) !== JSON.stringify(preview.base)
        ) {
          changed = true;
          return current;
        }
        return preview.data;
      },
      { undoLabel: "schemaimport" },
    );
    if (changed)
      return "Planen har uppdaterats sedan förhandsgranskningen. Granska importen igen innan du ersätter något.";
    setWeek(preview.changes[0].week);
    setDaySelection(null);
    setView("planner");
    return undefined;
  }
  function importGoogle(
    snapshot: GoogleSnapshot,
    replan: boolean,
    categories: GoogleCategoryChoices,
  ) {
    setData((current) =>
      current
        ? {
            ...previewGoogleImport(current, snapshot, replan, categories).data,
            ...(snapshot.transport === "ical"
              ? {
                  icalCalendar: {
                    calendarId: snapshot.calendarIds[0],
                    autoRefresh: true,
                  },
                }
              : {}),
          }
        : current,
    );
    setGoogleOpen(false);
    notify(
      "Google-händelserna har importerats. Planeringskonflikter visas under kalendern.",
    );
  }
  function resetPlanAndStatistics() {
    if (configured && cloud.phase === "conflict") return;
    const currentWeek = monday(today());
    setBlockedSave(false);
    setData(
      (current) => (current ? resetPlanning(current, currentWeek) : current),
      {
        history: !blockedSave,
        undoLabel: "nollställning av planering och statistik",
      },
    );
    setResetOpen(false);
    setCategoryFilter("all");
    setMobileFiltersOpen(false);
    setDaySelection(null);
    setWeek(currentWeek);
    navigate("planner");
    notify("Planering och statistik har nollställts.");
    requestAnimationFrame(() =>
      window.scrollTo({ top: 0, behavior: "instant" }),
    );
  }
  const weekControls = (
    <div className="week-controls">
      <button
        className="icon-button"
        aria-label="Föregående vecka"
        onClick={() => changeWeek(addDays(week, -7))}
      >
        <ChevronLeft size={18} />
      </button>
      <div className="week-title">
        <span className="app-week-number">Vecka {weekNumber(week)}</span>
        <span>{weekLabel(week)}</span>
      </div>
      <button
        className="icon-button"
        aria-label="Nästa vecka"
        onClick={() => changeWeek(addDays(week, 7))}
      >
        <ChevronRight size={18} />
      </button>
    </div>
  );
  const applyWorkPlan = (next: AppData, base: AppData) => {
    let applied = false;
    setData(
      (current) => {
        if (!current || JSON.stringify(current) !== JSON.stringify(base))
          return current;
        applied = true;
        return next;
      },
      { undoLabel: "veckoplan från mål och vanor" },
    );
    if (applied) notify("Passen är kopplade till veckans uppgifter och vanor.");
    return applied;
  };
  const calendarTools = (
    <>
      <button
        className="text-button undo-action"
        disabled={!undoAvailable}
        title={
          undoLabel
            ? `Ångra: ${undoLabel}`
            : "Inget att ångra i den här sessionen"
        }
        onClick={performUndo}
        aria-label="Ångra senaste ändringen"
      >
        <Undo2 size={16} />
        Ångra
      </button>
      <button
        className="text-button print-button"
        onClick={() => window.print()}
      >
        <Printer size={16} /> Skriv ut
      </button>
      <button
        className="text-button generate-button"
        aria-label="Fördela tid automatiskt"
        onClick={() => setGenerator(true)}
      >
        <Sparkles size={16} /> Fördela tid automatiskt
      </button>
      <button
        className="text-button google-calendar-button"
        onClick={() => setGoogleOpen(true)}
        aria-label="Öppna Google Kalender"
      >
        <CalendarDays size={16} />
        <span>Google Kalender</span>
      </button>
    </>
  );
  const generationData = {
    ...data,
    settings: { ...weekData.settings, autoPlanning: automaticDraft },
  };
  const generation = generator
    ? generateWeek(
        week,
        generationData,
        plan,
        automaticDraft ? { notBefore: planningBoundary() } : {},
      )
    : null;
  const storageStatus = (
    <StorageStatus
      compact={standalone && mobile}
      configured={configured}
      state={cloud}
      onAccount={() => setAccount(true)}
      onRetry={() => {
        void retry();
      }}
      onResolve={(choice) => {
        void resolveConflict(choice);
      }}
    />
  );
  const isCalendar = view === "planner";
  const categoryFilters = (
    <CategoryFilter
      categories={data.categories}
      selected={categoryFilter}
      onChange={setCategoryFilter}
      count={
        filterActivities.filter((a) => a.categoryId === categoryFilter).length
      }
      total={filterActivities.length}
    />
  );
  const dayFocus = (
    <DayFocus
      week={week}
      days={days}
      activeDay={activeDay}
      activities={activities}
      onSelectDay={(day) => {
        if (day >= weekendStartsOn(weekData.settings)) setWeekendOpen(true);
        selectDay(day);
      }}
    />
  );
  function bookDeadline(id: string) {
    let errors: string[] = [];
    setData(
      (current) => {
        if (!current) return current;
        const result = bookDeadlineWork(current, id);
        errors = result.errors;
        if (result.activities.length)
          notify("Arbetstid före deadline är bokad.");
        return result.data;
      },
      { undoLabel: "deadlinebokning" },
    );
    return errors;
  }
  const navigationItem = ({ id, label, icon: Icon }: (typeof NAV)[number]) => (
    <button
      key={id}
      aria-label={standalone && mobile ? APP_NAV_LABELS[id] : label}
      className={`nav-item ${view === id ? "active" : ""}`}
      data-primary={
        ["planner", "career", "network"].includes(id) ? "true" : undefined
      }
      aria-current={view === id ? "page" : undefined}
      onClick={(event) => {
        setCareerEntry(null);
        const menu = event.currentTarget.closest("details");
        if (menu) menu.open = false;
        navigate(id);
        if (id === "planner" && mobile) setCalendarMode("week");
        if (standalone && mobile) {
          if (id === "planner") changeWeek(monday(today()));
          requestAnimationFrame(() =>
            window.scrollTo({ top: 0, behavior: "instant" }),
          );
        }
      }}
    >
      <Icon size={15} />
      <span className="nav-label">
        {mobile && (standalone || id === "reflection" || id === "goals")
          ? APP_NAV_LABELS[id]
          : label}
      </span>
    </button>
  );
  const goalsView = (
    <GoalsView
      data={data}
      week={week}
      onToggle={toggleTask}
      onNew={() => setRoutineId("check:week-start")}
      onAddTask={(goalId, title) =>
        setData({
          ...data,
          tasks: [...data.tasks, { id: uid(), goalId, title, done: false }],
        })
      }
      onDelete={(id) => {
        if (
          window.confirm(
            "Ta bort målet och dess uppgifter? Planerade pass bevaras.",
          )
        )
          setData({
            ...data,
            goals: data.goals.filter((g) => g.id !== id),
            tasks: data.tasks.filter((t) => t.goalId !== id),
            weeks: Object.fromEntries(
              Object.entries(data.weeks).map(([w, p]) => [
                w,
                {
                  ...p,
                  activities: p.activities.map((a) =>
                    a.goalId === id
                      ? { ...a, goalId: undefined, taskId: undefined }
                      : a,
                  ),
                },
              ]),
            ),
          });
      }}
    />
  );
  const navigationBar = (
    <div className="navigation-bar">
      <nav className="workspace-navigation" aria-label="Huvudnavigation">
        {NAV.filter((item) =>
          ["planner", "career", "network"].includes(item.id),
        ).map(navigationItem)}
        <details
          className="navigation-more"
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.currentTarget.open = false;
              event.currentTarget.querySelector("summary")?.focus();
            }
          }}
        >
          <summary className="nav-item">
            <MoreHorizontal size={20} />
            <span>Mer</span>
          </summary>
          <div className="navigation-more-options">
            {NAV.filter(
              (item) => !["planner", "career", "network"].includes(item.id),
            ).map(navigationItem)}
          </div>
        </details>
      </nav>
      {!mobile && storageStatus}
      <WorkspaceTools
        showAccount={mobile}
        connected={Boolean(user)}
        onAccount={() => setAccount(true)}
        onHelp={() => setHelp(true)}
        undoLabel={undoAvailable ? undoLabel : ""}
        onUndo={performUndo}
      />
    </div>
  );
  const workspace = (
    <div
      className="app-shell mockup-workspace"
      data-view={view}
      data-calendar-mode={calendarMode}
      data-mobile-design={mobile ? "studio" : undefined}
    >
      <a className="skip-link" href="#main-content">
        Hoppa till innehållet
      </a>
      {mobile ? (
        <StudioHeader
          week={week}
          onHome={goHome}
          onSettings={() => navigate("settings")}
          onAccount={() => setAccount(true)}
        />
      ) : (
        <PlannerMasthead
          onHome={goHome}
          dayFocus={
            (mobile || calendarMode === "day") && isCalendar
              ? dayFocus
              : undefined
          }
          week={week}
          settings={weekData.settings}
          minutes={Object.values(categoryMinutes(activities)).reduce(
            (sum, n) => sum + n,
            0,
          )}
        />
      )}
      {navigationBar}
      <div className="main-shell">
        <main id="main-content" tabIndex={-1}>
          <div
            className={`main-heading ${view === "planner" ? "calendar-page-heading" : ""}`}
          >
            <div>
              <h1>{NAV.find((n) => n.id === view)?.label}</h1>
            </div>
          </div>
          {mobile &&
            !(view === "planner" && calendarMode === "week") &&
            storageStatus}
          {ical.error && data.icalCalendar?.autoRefresh && !googleOpen && (
            <div className="ical-sync-error" role="status">
              <p>{ical.error}</p>
              <button
                className="text-button"
                onClick={() => setGoogleOpen(true)}
              >
                Hantera kalenderanslutning
              </button>
            </div>
          )}
          {storageError && (
            <div className="storage-error" role="alert">
              <AlertCircle size={18} />
              <span>{storageError}</span>
              <button
                className="text-button"
                onClick={() => navigate("settings")}
              >
                Till inställningar
              </button>
            </div>
          )}
          {startupError && (
            <section
              className="storage-error"
              role="alert"
              aria-label="Veckoplanens uppdatering stoppades"
            >
              <div>
                <p>
                  <strong>
                    Veckoplanen kunde inte uppdateras automatiskt.
                  </strong>{" "}
                  Du kan fortsätta använda din sparade plan eller importera ett
                  schema.
                </p>
                <details>
                  <summary>Visa felorsak</summary>
                  <p>{startupError}</p>
                </details>
              </div>
              <a
                className="button secondary"
                href={appPath("/importera-schema/")}
              >
                Öppna schemaimporten
              </a>
            </section>
          )}
          {view === "planner" && (
            <>
              <PlanningShortcuts
                reviewLabel={reviewCheckLabel(weekData.settings)}
                startLabel={startCheckLabel(weekData.settings)}
                showStart={
                  !weekData.settings.importedSchedule ||
                  templateBlocks(weekData.settings).some(
                    (b) => b.routine === "week-start",
                  )
                }
                showReview={
                  !weekData.settings.importedSchedule ||
                  templateBlocks(weekData.settings).some(
                    (b) => b.routine === "week-review",
                  )
                }
                onImport={() => setScheduleImportOpen(true)}
                key={`${user?.id ?? "local"}-${week}-${undoVersion}`}
                onCheck={(kind) => setRoutineId(`check:${kind}`)}
                onAdd={(kind) => {
                  if (kind === "pass")
                    setEditor({
                      date: addDays(week, activeDay),
                      start: weekData.settings.start,
                    });
                  if (kind === "task")
                    setStudioTaskDate(addDays(week, activeDay));
                  if (kind === "goal") setNewGoal(true);
                  if (kind === "habit")
                    setNewHabit({
                      id: uid(),
                      title: "",
                      createdOn: today(),
                      schedule: { kind: "days", days: [0, 1, 2, 3, 4] },
                    });
                }}
              />
              <ReplacedScheduleActivities
                activities={plan.replacedActivities ?? []}
              />
              <div className="planner-columns">
                <aside
                  className="planner-habits"
                  aria-label="Veckans mål och vanor"
                >
                  <details className="week-context" open={!mobile}>
                    <summary>Mål och vanor</summary>
                    <WeeklyGoals
                      data={data}
                      week={week}
                      onAddTask={(goalId, title) =>
                        setData(
                          (current) =>
                            current &&
                            current.goals.some((g) => g.id === goalId)
                              ? {
                                  ...current,
                                  tasks: [
                                    ...current.tasks,
                                    {
                                      id: uid(),
                                      goalId,
                                      title,
                                      done: false,
                                      estimatedMinutes: 60,
                                    },
                                  ],
                                }
                              : current,
                          { undoLabel: "uppgift för veckomål" },
                        )
                      }
                      onToggle={toggleTask}
                      onReview={setResolutionTaskId}
                      onPlan={(taskId) => {
                        const task = data.tasks.find((t) => t.id === taskId);
                        if (task?.date && monday(task.date) !== week)
                          changeWeek(monday(task.date));
                        setWorkPlanning({ taskId });
                      }}
                      onOpen={(a) => editInWeek(monday(a.date), a)}
                    />
                    <HabitTracker
                      key={`${user?.id ?? "local"}-${undoVersion}`}
                      data={data}
                      week={week}
                      onWeek={changeWeek}
                      onEditing={setHabitEditing}
                      onPlan={(habitId) => setWorkPlanning({ habitId })}
                      onOpen={(a) => editInWeek(monday(a.date), a)}
                      onToggle={(id, date) =>
                        setData(
                          (current) =>
                            current ? toggleHabit(current, id, date) : current,
                          { undoLabel: "avbockning av vana" },
                        )
                      }
                      onSave={(draft) =>
                        setData(
                          (current) =>
                            current ? saveHabit(current, draft) : current,
                          { undoLabel: "vana" },
                        )
                      }
                      onPause={(id) =>
                        setData(
                          (current) =>
                            current ? pauseHabit(current, id) : current,
                          { undoLabel: "paus av vana" },
                        )
                      }
                    />
                  </details>
                </aside>
                <div className="planner-calendar">
                  <JobSessionLauncher
                    data={data}
                    week={week}
                    onChoose={(target) => setJobSessionEditing({ target })}
                    onStart={startJobSession}
                    onWork={(id) => startDailyFocus({kind: "application", id, title: data.applications?.find(job => job.id === id)?.role ?? "Jobb"})}
                    onBrowse={(tab) => { setCareerEntry({id: "job-session:" + tab, tab}); navigate("career"); }}
                  />
                  <DailyStart
                    data={data}
                    week={week}
                    onOpen={(a) => {
                      selectDay(weekday(a.date));
                      openActivity(a);
                    }}
                    onPlan={(taskId) => setWorkPlanning({ taskId })}
                    onUpdateTodos={updateDailyTodos}
                    onCheckIn={() => setCheckInDate(today())}
                    onGentle={() => setGentleOpen(true)}
                  />
                  <PlanningQueue
                    data={data}
                    week={week}
                    onAction={(item) => {
                      if (item.kind === "plan") setWorkPlanning(item.scope);
                      if (item.kind === "task") setResolutionTaskId(item.id);
                      if (item.kind === "missed") reschedule(item.item);
                      if (item.kind === "deadline") {
                        const errors = bookDeadline(item.id);
                        if (errors.length) notify(errors.join(" "));
                      }
                      if (item.kind === "career") {
                        if (!item.followup) setQueueAction(item.action);
                        else {
                          setResolutionCareerId(item.action.id);
                        }
                      }
                    }}
                  />
                  {mobile && calendarMode === "week" ? (
                    <StudioWeek
                      weekendFrom={weekendStartsOn(weekData.settings)}
                      data={weekData}
                      week={week}
                      activities={activities}
                      activeDay={activeDay}
                      onSelectDay={selectDay}
                      onDay={() => setCalendarMode("day")}
                      onWeek={changeWeek}
                      onOpen={openActivity}
                      onStatus={(activity, done) =>
                        setActivityStatus(activity, done ? "done" : "planned")
                      }
                      onCreate={(date) =>
                        setEditor({ date, start: weekData.settings.start })
                      }
                    />
                  ) : (
                    <>
                      {mobile && (
                        <div className="studio-today-heading">{dayFocus}</div>
                      )}
                      <section className="week-section">
                        <div className="week-toolbar">
                          <div className="toolbar-week-controls">
                            {weekControls}
                          </div>
                          <button
                            className="text-button this-week-button"
                            onClick={() => changeWeek(monday(today()))}
                          >
                            {currentWeek
                              ? mobile
                                ? "Idag"
                                : "Denna vecka"
                              : "Till idag"}
                          </button>
                          {!mobile && (
                            <div
                              className="calendar-view-switch"
                              role="group"
                              aria-label="Kalendervy"
                            >
                              <button
                                aria-pressed={calendarMode === "day"}
                                onClick={() => setCalendarMode("day")}
                              >
                                Dag
                              </button>
                              <button
                                aria-pressed={calendarMode === "week"}
                                onClick={() => setCalendarMode("week")}
                              >
                                Vecka
                              </button>
                            </div>
                          )}
                          {!mobile && (
                            <div className="toolbar-category-filters">
                              <details className="calendar-filter-options">
                                <summary>
                                  Filtrera pass
                                  {categoryFilter !== "all"
                                    ? ` · ${categoryLabel(data.categories.find((category) => category.id === categoryFilter))}`
                                    : ""}
                                </summary>
                                <div className="calendar-filter-options-panel">
                                  {categoryFilters}
                                </div>
                              </details>
                            </div>
                          )}
                          <div className="week-actions">
                            {mobile && (
                              <details className="calendar-tools-menu">
                                <summary>
                                  <MoreHorizontal
                                    size={19}
                                    aria-hidden="true"
                                  />{" "}
                                  Verktyg
                                </summary>
                                <div
                                  className="calendar-menu-options"
                                  onClick={(event) => {
                                    if (
                                      (event.target as Element).closest(
                                        "button",
                                      )
                                    ) {
                                      const menu =
                                        event.currentTarget.closest("details");
                                      if (menu) menu.open = false;
                                      menu?.querySelector("summary")?.focus();
                                    }
                                  }}
                                >
                                  <button
                                    className="text-button"
                                    aria-expanded={mobileFiltersOpen}
                                    aria-controls="calendar-category-filters"
                                    onClick={() =>
                                      setMobileFiltersOpen((open) => !open)
                                    }
                                  >
                                    <ListFilter size={16} />
                                    {mobileFiltersOpen
                                      ? "Dölj filter"
                                      : "Filtrera pass"}
                                  </button>
                                  {calendarTools}
                                  <AppInstallButton className="text-button" />
                                </div>
                              </details>
                            )}
                          </div>
                        </div>
                        <div
                          className={`week-layout ${view === "planner" ? "full-calendar" : ""}`}
                        >
                          <div className="week-board">
                            {mobile && categoryFilter !== "all" && (
                              <div className="mobile-active-filter">
                                <span>
                                  Visar{" "}
                                  {categoryLabel(
                                    data.categories.find(
                                      (c) => c.id === categoryFilter,
                                    ),
                                  )}
                                </span>
                                <button
                                  className="text-button"
                                  onClick={() => setCategoryFilter("all")}
                                >
                                  Visa alla
                                </button>
                              </div>
                            )}
                            {mobile && (
                              <div
                                id="calendar-category-filters"
                                className={`calendar-filters ${mobileFiltersOpen ? "is-open" : ""}`}
                              >
                                {categoryFilters}
                              </div>
                            )}
                            <Calendar
                              weekendFrom={weekendStartsOn(weekData.settings)}
                              mobile={mobile || calendarMode === "day"}
                              showWeekends={weekendOpen}
                              activeDay={activeDay}
                              onSelectDay={selectDay}
                              onDelete={(a) => deleteActivity(a.id, false)}
                              week={week}
                              data={weekData}
                              activities={activities}
                              categoryFilter={categoryFilter}
                              onEdit={openActivity}
                              onMove={move}
                              onSwap={(a, target) => {
                                swap(a.id, target.id);
                              }}
                              onStatusChange={setActivityStatus}
                              onCreate={(date, start, end) =>
                                setEditor({
                                  date,
                                  start: start ?? weekData.settings.start,
                                  end,
                                })
                              }
                            />
                            {!mobile && (
                              <WeekExtras
                                data={data}
                                week={week}
                                activities={activities}
                                weekendOpen={weekendOpen}
                                onWeekend={() => {
                                  if (
                                    weekendOpen &&
                                    activeDay >=
                                      weekendStartsOn(weekData.settings)
                                  )
                                    selectDay(
                                      days.find(
                                        (d) =>
                                          d <
                                          weekendStartsOn(weekData.settings),
                                      ) ?? 0,
                                    );
                                  setWeekendOpen((open) => !open);
                                }}
                                onOpen={openActivity}
                              />
                            )}
                            <div className="bottomstrip">
                              <span>
                                {time(weekData.settings.start)} / Start
                              </span>
                              <span
                                className="registration-line"
                                aria-hidden="true"
                              />
                              <span>{time(weekData.settings.end)} / Slut</span>
                            </div>
                          </div>
                        </div>
                      </section>
                      {!mobile && (
                        <div className="calendar-secondary-controls">
                          <div className="calendar-secondary-tools">
                            {calendarTools}
                            {calendarMode === "week" && dayFocus}
                          </div>
                        </div>
                      )}
                      {view === "planner" && (
                        <details className="info-drawer">
                          <summary>
                            <span className="section-tag">[ Bilaga 01 ]</span>
                            <strong>Planinfo / mål / tidsfördelning</strong>
                            <span aria-hidden="true">＋</span>
                          </summary>
                          <EditorialSidebar
                            data={weekData}
                            plan={plan}
                            goals={goals}
                            focus={focus}
                            onToggleTask={toggleTask}
                            onGoalView={() => navigate("goals")}
                            onSettings={() => navigate("settings")}
                            onEdit={openActivity}
                            onComplete={(activity) => {
                              setActivityStatus(activity, "done");
                              notify("Genomförd tid är sparad.");
                            }}
                          />
                        </details>
                      )}
                      <PlanNotices
                        conflicts={conflicts}
                        onSettings={() => navigate("settings")}
                      />

                      {view === "planner" && (
                        <details className="activity-list">
                          <summary>Alla veckans pass</summary>
                          <h3>Veckans pass</h3>
                          <p className="muted">
                            Öppna ett pass för att ändra tid, status, mål eller
                            återkommande regel. Genomförd tid följs upp i
                            veckoreflektionen.
                          </p>
                          <div className="activity-table">
                            {activities.map((a) => (
                              <button
                                key={a.id}
                                onClick={() =>
                                  setEditor({ activity: a, date: a.date })
                                }
                              >
                                <span
                                  className="activity-dot"
                                  style={{
                                    background: data.categories.find(
                                      (c) => c.id === a.categoryId,
                                    )?.color,
                                  }}
                                />
                                <strong>{a.title}</strong>
                                <span>
                                  {a.date.slice(5)} · {time(a.start)}–
                                  {time(a.end)}
                                </span>
                                <span>
                                  {a.status === "done"
                                    ? "Genomförd"
                                    : a.status === "skipped"
                                      ? "Blev inte av"
                                      : a.blockType === "locked"
                                        ? "Låst"
                                        : a.blockType === "protected"
                                          ? "Skyddad"
                                          : "Flexibel"}
                                </span>
                                <ArrowUpRight size={15} />
                              </button>
                            ))}
                          </div>
                        </details>
                      )}
                    </>
                  )}
                </div>
              </div>
            </>
          )}
          {(view === "career" || view === "network") && (
            <CareerView
              key={`${view}-${user?.id ?? "local"}-${undoVersion}-${careerEntry?.id ?? ""}`}
              storageScope={user?.id ?? "local"}
              week={week}
              onWeek={() => navigate("planner")}
              initialTab={careerEntry?.tab}
              initialActionId={
                careerEntry?.tab === "actions" ? careerEntry.id : undefined
              }
              initialRecord={careerEntry?.record}
              session={careerEntry?.session}
              onSessionStart={startJobSession}
              section={view === "network" ? "network" : "jobs"}
              data={data}
              onEditing={setCareerEditing}
              onChange={(next, base) => {
                setData(
                  (current) => {
                    if (
                      !current ||
                      JSON.stringify(current) !== JSON.stringify(base)
                    ) {
                      notify(
                        "Arbetsytan har ändrats. Öppna formuläret eller förhandsvisningen igen.",
                      );
                      return current;
                    }
                    return next;
                  },
                  { undoLabel: "jobb och nätverk" },
                );
              }}
              onOpen={(activity) => {
                navigate("planner");
                changeWeek(monday(activity.date));
                setDaySelection({
                  week: monday(activity.date),
                  day: weekday(activity.date),
                });
                setEditor({ activity, date: activity.date });
              }}
            />
          )}
          {view === "goals" && goalsView}
          {view === "reflection" && (
            <>
              <div className="reflection-week">
                <button
                  className="icon-button"
                  aria-label="Föregående reflektionsvecka"
                  onClick={() => changeWeek(addDays(week, -7))}
                >
                  <ChevronLeft size={18} />
                </button>
                <span>
                  Vecka {weekNumber(week)} · {weekLabel(week)}
                </span>
                <button
                  className="icon-button"
                  aria-label="Nästa reflektionsvecka"
                  onClick={() => changeWeek(addDays(week, 7))}
                >
                  <ChevronRight size={18} />
                </button>
              </div>
              <ReflectionView
                data={data}
                week={week}
                storageLabel={
                  configured
                    ? syncLabel(cloud)
                    : "Sparas automatiskt på enheten"
                }
                onWeek={changeWeek}
                onChange={(r) =>
                  setData({
                    ...data,
                    reflections: { ...data.reflections, [week]: r },
                  })
                }
              />
            </>
          )}
          {view === "settings" && (
            <SettingsView
              key={`settings-${week}-${undoVersion}`}
              data={data}
              week={week}
              cloudEnabled={configured}
              onGoogle={() => setGoogleOpen(true)}
              onCategoryRules={(rules) =>
                setData(
                  (current) =>
                    current
                      ? { ...current, calendarCategoryRules: rules }
                      : current,
                  { undoLabel: "kategoriregler" },
                )
              }
              onApplyCategoryRules={() => {
                setData(
                  (current) => {
                    if (!current) return current;
                    const result = applyCalendarCategoryRules(current);
                    return replanAfterBookings(
                      result.data,
                      Object.keys(current.weeks).filter(
                        (key) => current.weeks[key] !== result.data.weeks[key],
                      ),
                    );
                  },
                  { undoLabel: "kategorisering av sparade bokningar" },
                );
                notify(
                  "Kategorireglerna har tillämpats. Manuella kategorival har behållits.",
                );
              }}
              onApply={applySettings}
              onImportSchedule={() => setScheduleImportOpen(true)}
              onImport={replaceData}
              onRemoveRecurring={(id) =>
                setData({
                  ...data,
                  recurring: data.recurring.filter((r) => r.id !== id),
                })
              }
              onAccount={() => setAccount(true)}
              onReset={() => setResetOpen(true)}
            />
          )}
          <BackCoverInfo
            storageText={
              configured
                ? "Planer, mål och reflektioner sparas automatiskt i ditt konto."
                : "Planer, mål och reflektioner sparas på den här enheten. Molnanslutning saknas."
            }
            onReflection={() => navigateAndReveal("reflection", "main-content")}
            onStorage={() => navigateAndReveal("settings", "storage-settings")}
          />
          <footer className="page-footer">
            <span>Veckoverket / Nr 005 / Punk × Riso</span>
            <span>
              {storageError
                ? "Lagring behöver ses över"
                : blockedSave
                  ? "Originalplanen är skyddad"
                  : configured
                    ? syncLabel(cloud)
                    : "Ändringar sparas på den här enheten"}
              <span className="footer-dot" />
              Europe/Stockholm
            </span>
          </footer>
        </main>
      </div>
      {notice && (
        <div className="toast" role="status">
          <span>{notice}</span>
          {undoAvailable && (
            <button
              className="text-button"
              onClick={performUndo}
              aria-label="Ångra senaste ändringen"
            >
              Ångra
            </button>
          )}
          <button
            className="icon-button"
            onClick={() => setNotice("")}
            aria-label="Stäng meddelandet"
          >
            <X size={16} />
          </button>
        </div>
      )}
      {scheduleImportOpen && (
        <ScheduleImport
          key={`schedule-import-${user?.id ?? "local"}`}
          data={data}
          week={week}
          cloudEnabled={configured}
          cloudPhase={cloud.phase}
          saveError={
            blockedSave
              ? storageError ||
                "Den sparade originalplanen är skyddad. Läs in en giltig plan före importen."
              : storageError || cloud.error
          }
          onApply={importSchedule}
          onVerify={verifyImport}
          onRetry={() => {
            void syncNow();
          }}
          onClose={() => setScheduleImportOpen(false)}
          onView={() => {
            setScheduleImportOpen(false);
            window.history.replaceState(null, "", `${appPath()}?week=${week}`);
          }}
        />
      )}
      {resetOpen && (
        <ResetPlanningModal
          data={data}
          cloudEnabled={configured}
          protectedCopy={blockedSave}
          blockedReason={
            configured && cloud.phase === "conflict"
              ? "Lös versionskonflikten innan du nollställer. Välj vilken plan som ska användas under Konto & molnlagring."
              : undefined
          }
          onClose={() => setResetOpen(false)}
          onConfirm={resetPlanAndStatistics}
        />
      )}
      {googleOpen && (
        <GoogleCalendarModal
          data={data}
          week={week}
          connection={google}
          ical={ical}
          onIcalAutomatic={(enabled) =>
            setData((current) =>
              current?.icalCalendar
                ? {
                    ...current,
                    icalCalendar: {
                      ...current.icalCalendar,
                      autoRefresh: enabled,
                    },
                  }
                : current,
            )
          }
          onIcalDisconnected={() =>
            setData(
              (current) => {
                if (!current) return current;
                const { icalCalendar: _feed, ...rest } = current;
                return rest;
              },
              { history: false },
            )
          }
          onImport={importGoogle}
          onRemove={() => {
            setData((current) => {
              if (!current) return current;
              const next = removeGoogleImports(current);
              return replanAfterBookings(
                next,
                Object.keys(current.weeks).filter((key) =>
                  current.weeks[key].activities.some((a) => a.external),
                ),
              );
            });
            notify(
              "Importerade Google-händelser har tagits bort från Veckoverket.",
            );
          }}
          onClose={() => setGoogleOpen(false)}
        />
      )}
      {jobSessionEditing && (
        <JobSearchSession
          data={data}
          initialTarget={jobSessionEditing.target}
          onClose={() => setJobSessionEditing(null)}
          onSave={(next, target, startId) => {
            setData(
              (current) => {
                if (
                  !current ||
                  JSON.stringify(current) !== JSON.stringify(data)
                ) {
                  notify("Planen har ändrats. Öppna passet igen.");
                  return current;
                }
                return next;
              },
              { undoLabel: "valda jobb för jobbsökarpass" },
            );
            setJobSessionEditing(null);
            if (startId) startJobSession(startId, target);
            notify(
              "Jobben är valda för ditt befintliga pass. Inga tider har ändrats.",
            );
          }}
        />
      )}
      {editor && (
        <ActivityEditor
          activity={editor.activity}
          initialStart={editor.start}
          initialEnd={editor.end}
          followUp={editor.followUp}
          data={weekData}
          activities={activities}
          date={editor.date}
          onSave={saveActivity}
          onSwap={swap}
          onJobSearch={
            editor.activity &&
            jobSearchSessions(data).some(
              (session) =>
                session.activityId === editor.activity?.id &&
                session.activity.date === editor.activity?.date,
            )
              ? () => {
                  if (!editor.activity) return;
                  setJobSessionEditing({
                    target: {
                      week: monday(editor.activity.date),
                      activityId: editor.activity.id,
                    },
                  });
                  setEditor(null);
                }
              : undefined
          }
          onSaveInterview={(applicationId, interviewId, input, complete) => {
            setData(
              (current) =>
                current
                  ? saveInterviewNotes(
                      current,
                      applicationId,
                      interviewId,
                      input,
                      complete,
                    )
                  : current,
              { undoLabel: "intervjuanteckningar" },
            );
            setEditor(null);
          }}
          onDelete={deleteActivity}
          onCategorize={(activity, categoryId) => {
            setData((current) => {
              if (!current) return current;
              const affected = Object.keys(current.weeks).filter((key) =>
                current.weeks[key].activities.some(
                  (a) =>
                    a.external?.calendarId === activity.external?.calendarId &&
                    a.external?.eventId === activity.external?.eventId,
                ),
              );
              return replanAfterBookings(
                categorizeGoogleEvent(current, activity, categoryId),
                affected,
              );
            });
            setEditor(null);
            notify("Bokningens kategori är sparad.");
          }}
          onClose={() => setEditor(null)}
        />
      )}
      {resolutionTaskId &&
        data.tasks.find((t) => t.id === resolutionTaskId) && (
          <TaskResolution
            key={resolutionTaskId}
            task={data.tasks.find((t) => t.id === resolutionTaskId)!}
            nextBooking={workBookings(data, "task", resolutionTaskId).find(
              (a) =>
                a.status === "planned" &&
                (a.date > planningBoundary().date ||
                  (a.date === planningBoundary().date &&
                    a.end > planningBoundary().minute)),
            )}
            completed={workBookings(data, "task", resolutionTaskId).some(
              (a) => a.status === "done",
            )}
            onClose={() => setResolutionTaskId(null)}
            onDecision={(decision) => {
              setData(
                (current) =>
                  current
                    ? decideTask(current, resolutionTaskId, decision)
                    : current,
                { undoLabel: "nästa steg för uppgift" },
              );
              const taskId = resolutionTaskId;
              setResolutionTaskId(null);
              if (decision.kind === "more") {
                if (decision.date && monday(decision.date) !== week)
                  changeWeek(monday(decision.date));
                setWorkPlanning({ taskId });
              } else
                notify(
                  decision.kind === "done"
                    ? "Uppgiften är klar."
                    : decision.kind === "waiting"
                      ? "Bevakningen är sparad."
                      : "Uppgiften är släppt.",
                );
            }}
          />
        )}
      {checkInDate && (
        <DailyCheckInModal
          key={checkInDate}
          data={data}
          date={checkInDate}
          onClose={() => setCheckInDate(null)}
          onRemove={() => {
            setData(
              (current) =>
                current ? removeDailyCheckIn(current, checkInDate) : current,
              { undoLabel: "återställning av dagens lista" },
            );
            setCheckInDate(null);
          }}
          onSave={(value, start) => updateDailyTodos(value, start, checkInDate)}
        />
      )}
      {gentleOpen && (
        <GentleDayModal
          data={data}
          onClose={() => setGentleOpen(false)}
          onApply={(next, base) => {
            let applied = false;
            setData(
              (current) => {
                if (
                  !current ||
                  JSON.stringify(current) !== JSON.stringify(base)
                )
                  return current;
                applied = true;
                return next;
              },
              { undoLabel: "lättare plan för idag" },
            );
            if (applied)
              notify("Dagens plan är anpassad. Uppgifterna finns kvar.");
            return applied;
          }}
        />
      )}
      {workPlanning && (
        <WeeklyWorkPlanner
          data={data}
          week={week}
          scope={workPlanning}
          onClose={() => {
            const check = workPlanning.returnCheck;
            setWorkPlanning(null);
            if (check) setRoutineId(check);
          }}
          onApply={applyWorkPlan}
        />
      )}
      {routineActivity && (
        <WeeklyRoutineModal
          activity={routineActivity}
          onCreateGoals={(drafts) => {
            let count = 0;
            setData(
              (current) => {
                if (!current) return current;
                const next = addMondayGoals(current, week, drafts);
                count = next.goals.length - current.goals.length;
                return next;
              },
              { undoLabel: "veckomål från måndagschecken" },
            );
            return count;
          }}
          scheduled={activities.some((a) => a.id === routineActivity.id)}
          onApplyPlan={applyWorkPlan}
          data={data}
          week={week}
          storageLabel={
            configured ? syncLabel(cloud) : "Sparas automatiskt på enheten"
          }
          onChange={(reflection) =>
            setData((current) =>
              current
                ? {
                    ...current,
                    reflections: { ...current.reflections, [week]: reflection },
                  }
                : current,
            )
          }
          onTask={toggleTask}
          onReviewFinish={(ids) =>
            setData(
              (current) => (current ? reviewWeek(current, week, ids) : current),
              { undoLabel: "veckocheck och nästa vecka" },
            )
          }
          onTaskDecision={(id, decision) =>
            setData(
              (current) =>
                current ? decideTask(current, id, decision) : current,
              { undoLabel: "uppgiftens nästa steg" },
            )
          }
          onComplete={() => {
            updatePlan({
              ...plan,
              activities: activities.map((a) =>
                a.id === routineActivity.id ? { ...a, status: "done" } : a,
              ),
            });
            setRoutineId(null);
          }}
          onEdit={() => {
            setRoutineId(null);
            setEditor({
              activity: routineActivity,
              date: routineActivity.date,
            });
          }}
          onGoals={() => {
            setRoutineId(null);
            navigate("goals");
          }}
          onNextWeek={() => {
            changeWeek(addDays(week, 7));
            navigate("planner");
          }}
          onClose={() => setRoutineId(null)}
        />
      )}
      {resolutionCareerId &&
        careerActions(data).find(
          (a) => a.id === resolutionCareerId && a.status === "open",
        ) &&
        (() => {
          const action = careerActions(data).find(
            (a) => a.id === resolutionCareerId,
          )!;
          const completed = Object.values(data.weeks).some((p) =>
            p.activities.some(
              (a) => a.careerActionId === action.id && a.status === "done",
            ),
          );
          return (
            <TaskResolution
              key={action.id}
              allowDrop={false}
              context={
                action.applicationId
                  ? `Jobb · ${data.applications?.find((a) => a.id === action.applicationId)?.organization ?? "Ansökan"}`
                  : `Nätverk · ${data.contacts?.find((c) => c.id === action.contactId)?.name ?? "Kontakt"}`
              }
              task={{
                id: action.id,
                goalId: "",
                title: action.title,
                done: false,
                waitingFor:
                  action.kind === "waiting" ? action.owner : undefined,
                reviewOn: action.date,
              }}
              completed={completed}
              onClose={() => setResolutionCareerId(null)}
              onDecision={(decision) => {
                setData(
                  (current) =>
                    current
                      ? resolveCareerTask(current, action.id, decision)
                      : current,
                  { undoLabel: "nästa steg för jobb och nätverk" },
                );
                setResolutionCareerId(null);
                if (decision.kind === "more")
                  setQueueAction({
                    ...action,
                    kind: "task",
                    date: decision.date!,
                    minutes: decision.minutes,
                  });
                else
                  notify(
                    decision.kind === "done"
                      ? "Uppgiften är klar."
                      : "Bevakningen är sparad.",
                  );
              }}
            />
          );
        })()}
      {newHabit && (
        <HabitForm
          value={newHabit}
          data={data}
          onClose={() => setNewHabit(null)}
          onPause={() => setNewHabit(null)}
          onSave={(draft) => {
            setData(
              (current) => (current ? saveHabit(current, draft) : current),
              { undoLabel: "ny vana" },
            );
            setNewHabit(null);
          }}
        />
      )}
      {queueAction && (
        <BookingForm
          data={data}
          value={{
            title: queueAction.title,
            date: queueAction.date || today(),
            careerActionId: queueAction.id,
            minutes: queueAction.minutes,
            applicationId: queueAction.applicationId,
            contactId: queueAction.contactId,
          }}
          onClose={() => setQueueAction(null)}
          onSave={(next) => {
            setData(next, { undoLabel: "pass för nästa steg" });
            setQueueAction(null);
            notify("Uppgiften är bokad i kalendern.");
          }}
        />
      )}
      {newGoal && (
        <GoalForm
          data={data}
          week={week}
          onSave={(goal: Goal, tasks: Task[]) => {
            setData({
              ...data,
              goals: [...data.goals, goal],
              tasks: [...data.tasks, ...tasks],
            });
            setNewGoal(false);
            notify("Målet har skapats.");
          }}
          onClose={() => setNewGoal(false)}
        />
      )}
      {studioTaskDate && (
        <StudioTaskForm
          data={data}
          date={studioTaskDate}
          onClose={() => setStudioTaskDate(null)}
          onNewGoal={() => {
            setStudioTaskDate(null);
            setNewGoal(true);
          }}
          onSave={(title, goalId, date) => {
            setData(
              (current) =>
                current && current.goals.some((goal) => goal.id === goalId)
                  ? {
                      ...current,
                      tasks: [
                        ...current.tasks,
                        { id: uid(), title, goalId, date, done: false },
                      ],
                    }
                  : current,
              { undoLabel: "ny uppgift" },
            );
            setStudioTaskDate(null);
            notify("Uppgiften är sparad.");
          }}
        />
      )}
      {generator && generation && (
        <Modal
          title="Automatisk veckoplanering"
          description={
            usesWeekTemplate(weekData.settings)
              ? "Utgå från din veckomall, måndag–torsdag."
              : "Planera utifrån bokningar, tillgänglighet och tidsmål."
          }
          onClose={() => setGenerator(false)}
        >
          <div className="stack">
            <label className="switch-row">
              <span>
                Automatisk planering
                <small>
                  {usesWeekTemplate(weekData.settings)
                    ? "Behåll veckomallens tider när bokningar ändras. Öppna luckor fylls inte automatiskt."
                    : "Jobb och kompetens först i lediga tider. Planera om efter ändrade bokningar."}
                </small>
              </span>
              <input
                type="checkbox"
                checked={automaticDraft}
                onChange={(event) => setAutomaticDraft(event.target.checked)}
              />
            </label>
            <p>
              Oredigerade, planerade förslag ersätts. Dina egna, flyttade och
              redan genomförda pass bevaras. Låsta åtaganden och återkommande
              regler ligger till grund för den nya planen.
            </p>
            {automaticDraft && (
              <p>
                {usesWeekTemplate(weekData.settings)
                  ? "Påbörjade pass och tidigare datum behålls. Lunch, träning, hämtning och checkar följer veckomallen."
                  : "Påbörjade pass och tidigare datum behålls. Musikförmiddagar, lunch, familjetid och buffert följer dina regler."}{" "}
                Google-bokningar räknas med när du importerar eller uppdaterar
                dem.
              </p>
            )}
            <div className="generation-totals">
              {orderedCategories(data.categories)
                .filter((c) => c.id !== "rest" && c.id !== "family")
                .map((c) => (
                  <div key={c.id}>
                    <span>
                      <i style={{ background: c.color }} />
                      {categoryLabel(c)}
                    </span>
                    <strong>
                      {hours(
                        categoryMinutes(generation.plan.activities)[c.id] ?? 0,
                      )}
                    </strong>
                  </div>
                ))}
            </div>
            {generation.conflicts.length > 0 ? (
              <div className="preview-warning">
                {generation.conflicts.map((c) => (
                  <p key={c.id}>
                    <strong>{c.message}</strong>
                    <br />
                    {c.suggestion}
                  </p>
                ))}
              </div>
            ) : (
              <p className="preview-success">
                <Check size={17} />
                Inga konflikter i förslaget.
              </p>
            )}
            <button
              className="button primary"
              disabled={generation.conflicts.some(
                (c) => c.severity === "error",
              )}
              onClick={() => {
                setData({
                  ...data,
                  settings: { ...data.settings, autoPlanning: automaticDraft },
                  weeks: {
                    ...data.weeks,
                    [week]: linkedPlan(
                      generation.plan,
                      data.goals,
                      automaticDraft ? plan.activities : [],
                    ),
                  },
                });
                setGenerator(false);
                notify("Ditt nya veckoförslag är sparat.");
              }}
            >
              <Sparkles size={16} />
              {automaticDraft
                ? "Aktivera och använd planen"
                : "Använd förslaget"}
            </button>
            {data.settings.autoPlanning && (
              <button
                className="button secondary"
                onClick={() => {
                  setData({
                    ...data,
                    settings: { ...data.settings, autoPlanning: false },
                  });
                  setAutomaticDraft(false);
                  setGenerator(false);
                  notify(
                    "Automatisk planering är pausad. Den sparade planen behålls.",
                  );
                }}
              >
                Pausa automatisk planering
              </button>
            )}
          </div>
        </Modal>
      )}
      {account && (
        <Account
          data={data}
          user={user}
          state={cloud}
          onSync={retry}
          onLogout={logout}
          onClose={() => setAccount(false)}
        />
      )}
      {help && (
        <Modal title="Hjälp" onClose={() => setHelp(false)}>
          <div className="stack intro">
            <p>
              <strong>1. Välj veckans resultat.</strong>
              <br />
              Öppna måndagschecken och gå igenom Bestäm mål, Välj uppgifter och
              Boka tid. Använd Lägg till för ett nytt pass, en uppgift, ett mål
              eller en vana.
            </p>
            <p>
              <strong>2. Planera veckan.</strong>
              <br />
              Nästa steg samlar det som behöver tid eller uppföljning. Granska
              förslaget innan du lägger in passen. Du kan också dra direkt i
              veckokalenderns tomma ytor.
            </p>
            <p>
              <strong>3. Genomför och följ upp.</strong>
              <br />
              Efter ett uppgiftspass väljer du klart, mer tid eller väntar på
              svar. Veckochecken sparar resultaten och för valt arbete vidare
              till nästa vecka.
            </p>
            <details>
              <summary>Mål, uppgift, pass och vana</summary>
              <dl>
                <dt>Mål</dt>
                <dd>Det resultat du vill uppnå.</dd>
                <dt>Uppgift</dt>
                <dd>En konkret handling som leder mot målet.</dd>
                <dt>Pass</dt>
                <dd>Tid du avsätter i kalendern för arbetet.</dd>
                <dt>Vana</dt>
                <dd>Ett beteende du vill upprepa regelbundet.</dd>
              </dl>
            </details>
            <p>
              {configured
                ? "Planen sparas automatiskt i ditt konto. Väntande ändringar har en separat kopia på den här enheten och skickas när anslutningen återkommer."
                : "Planen sparas på den här enheten tills molnanslutningen har aktiverats."}{" "}
              Exportera en säkerhetskopia under inställningar.
            </p>
            <button className="button primary" onClick={() => setHelp(false)}>
              Stäng
              <ArrowRight size={16} />
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
  return <StartupTransition>{workspace}</StartupTransition>;
}
