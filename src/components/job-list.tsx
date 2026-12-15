"use client";
import { useEffect, useState } from "react";
import type { AppData, JobApplication } from "@/lib/types";
import {
  JOB_LANES,
  jobWorkspace,
  type JobLane,
  type JobRow,
} from "@/lib/job-workspace";
import { APPLICATION_STATUSES } from "@/lib/applications";
import { addDays, planningBoundary } from "@/lib/date";
import { weeklyJobIds } from "@/lib/job-search";
import { addDays as shiftDate, weekNumber } from "@/lib/date";
import type { JobWorkFilter } from "@/lib/use-job-navigation";

export function JobList({
  data,
  lane,
  onLane,
  workFilter,
  onWorkFilter,
  onAdd,
  onWatch,
  onReport,
  onSpontaneous,
  onOpen,
  onPrimary,
  onMessage,
  onRemove,
  query,
  onQuery,
  week,
  onWeek,
  onTogglePick,
  resumeId,
}: {
  data: AppData;
  lane: JobLane;
  onLane: (lane: JobLane) => void;
  workFilter: JobWorkFilter;
  onWorkFilter: (filter: JobWorkFilter) => void;
  onAdd: () => void;
  onWatch: () => void;
  onReport: () => void;
  onSpontaneous: () => void;
  onOpen: (application: JobApplication) => void;
  onPrimary: (row: JobRow) => void;
  onMessage: (application: JobApplication) => void;
  onRemove: (application: JobApplication) => void;
  query: string;
  onQuery: (query: string) => void;
  week: string;
  onWeek: (week: string) => void;
  onTogglePick: (id: string) => void;
  resumeId: string | null;
}) {
  const [boundary, setBoundary] = useState(planningBoundary);
  useEffect(() => {
    const timer = setInterval(() => setBoundary(planningBoundary()), 60000);
    return () => clearInterval(timer);
  }, []);
  const rows = jobWorkspace(data, boundary);
  const expired = (row: JobRow) =>
    row.application.status === "draft" &&
    Boolean(row.application.deadline && row.application.deadline < boundary.date);
  const todo = rows.filter((row) => row.lane === "todo");
  const drafts = todo.filter((row) => row.application.status === "draft" && !expired(row));
  const followups = todo.filter((row) => row.application.status !== "draft");
  const expiredDrafts = todo.filter(expired);
  const waiting = rows.filter((row) => row.lane === "waiting");
  const urgent = todo.filter((row) =>
    !expired(row) && Boolean(row.date && row.date <= addDays(boundary.date, 3)),
  );
  const chooseWork = (filter: JobWorkFilter) => {
    onWorkFilter(filter);
    onQuery("");
    onLane("todo");
  };
  const pickedIds = weeklyJobIds(data, week);
  const picks = pickedIds.flatMap((id) =>
    rows.filter((row) => row.application.id === id),
  );
  // Prefer imminent deadlines, then this week's selected jobs.
  // Expired drafts need manual review, never a suggestion to submit.
  const recommendation = urgent[0] ??
    picks.find((row) => row.lane === "todo" && !expired(row)) ??
    todo.find((row) => !expired(row));
  const resume = rows.find(
    (row) => row.application.id === resumeId && row.lane !== "closed",
  );
  const terms = query
    .toLocaleLowerCase("sv-SE")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const visible = rows.filter(
    (row) =>
      row.lane === lane &&
      (lane !== "todo" ||
        workFilter === "all" ||
        (workFilter === "draft" && drafts.includes(row)) ||
        (workFilter === "followup" && followups.includes(row)) ||
        (workFilter === "expired" && expiredDrafts.includes(row))) &&
      terms.every((term) =>
        `${row.application.role} ${row.application.organization} ${row.next} ${row.steps.map((s) => s.title).join(" ")}`
          .toLocaleLowerCase("sv-SE")
          .includes(term),
      ),
  ).sort((a, b) => {
    if (lane !== "todo") return 0;
    const ai = pickedIds.indexOf(a.application.id), bi = pickedIds.indexOf(b.application.id);
    return Number(urgent.includes(b)) - Number(urgent.includes(a)) ||
      (ai < 0 ? 999 : ai) - (bi < 0 ? 999 : bi);
  });
  return (
    <section className="job-workspace stack" aria-label="Jobblista">
      <div className="job-toolbar">
        <div>
          <h2>Mina jobb</h2>
          <p>Prioritera veckans jobb direkt i listan. Närmaste deadline går först.</p>
        </div>
        <div className="career-actions">
          <button className="button primary" onClick={onAdd}>
            Lägg till jobb
          </button>
          <button className="button secondary" onClick={onSpontaneous}>
            Registrera spontanansökan
          </button>
        </div>
      </div>
      <section className="career-card stack" aria-label="Jobbsökandets arbetsflöde">
        <h3>Arbetsflöde</h3>
        <div className="career-actions">
          <button type="button" className="button secondary" onClick={onWatch}>
            1. Hitta och bedöm
          </button>
          <button type="button" className="button secondary" onClick={() => chooseWork("draft")}>
            2. Förbered och sök ({drafts.length})
          </button>
          <button type="button" className="button secondary" onClick={() => chooseWork("followup")}>
            3. Följ upp ({followups.length})
          </button>
          <button type="button" className="button secondary" onClick={() => { onWorkFilter("all"); onQuery(""); onLane("waiting"); }}>
            Bevaka svar ({waiting.length})
          </button>
          <button type="button" className="button secondary" onClick={onReport}>
            4. Rapportera
          </button>
        </div>
        <p className="help">Rapportunderlaget bygger på det du redan registrerat. Inga ansökningar skickas automatiskt.</p>
        {recommendation ? (
          <div className="stack">
            <h4>Rekommenderad nästa insats</h4>
            <p><strong>{recommendation.application.role}</strong> · {recommendation.application.organization}</p>
            <p>{recommendation.next}{recommendation.date ? " · " + recommendation.date : ""}</p>
            <p className="help">{urgent.includes(recommendation) ? "Nära deadline eller dags för uppföljning." : picks.includes(recommendation) ? "Ett av veckans valda jobb." : "Nästa öppna arbetsuppgift."}</p>
            <div className="career-actions">
              <button type="button" className="button primary" onClick={() => onPrimary(recommendation)}>
                Arbeta med rekommenderat jobb
              </button>
            </div>
          </div>
        ) : (
          <p>Inga öppna arbetsuppgifter att rekommendera. Gå igenom jobbspaningen eller bevaka svar.</p>
        )}
        {expiredDrafts.length > 0 && (
          <div className="stack">
            <p><strong>{expiredDrafts.length} utkast med passerad ansökningsdag.</strong> Kontrollera om tjänsten fortfarande är öppen eller avsluta utkastet.</p>
            <div className="career-actions">
              <button type="button" className="button secondary" onClick={() => chooseWork("expired")}>
                Granska passerade deadlines
              </button>
            </div>
          </div>
        )}
      </section>
      <div className="career-actions" aria-label="Veckoprioritering">
        <button type="button" className="text-button" aria-label="Föregående valvecka" onClick={() => onWeek(shiftDate(week, -7))}>←</button>
        <p>Vecka {weekNumber(week)} · {picks.length} av 3 prioriterade</p>
        <button type="button" className="text-button" aria-label="Nästa valvecka" onClick={() => onWeek(shiftDate(week, 7))}>→</button>
      </div>
      {resume && (
        <section className="job-resume" aria-label="Fortsätt där du slutade">
          <div>
            <h3>Fortsätt där du slutade</h3>
            <p>
              {resume.application.role} · {resume.application.organization}
            </p>
            <p>{resume.next}</p>
          </div>
          <button
            type="button"
            className="button secondary"
            onClick={() => onPrimary(resume)}
          >
            Återuppta ansökan
          </button>
        </section>
      )}
      <div
        className="job-lanes"
        role="group"
        aria-label="Visa jobb efter arbetsläge"
      >
        {(Object.entries(JOB_LANES) as [JobLane, string][]).map(
          ([key, label]) => (
            <button
              key={key}
              className="button secondary"
              aria-pressed={lane === key}
              onClick={() => { onWorkFilter("all"); onLane(key); }}
            >
              {label}{" "}
              <span>({rows.filter((row) => row.lane === key).length})</span>
            </button>
          ),
        )}
      </div>
      <p className="help">
        {lane === "todo"
          ? "Närmaste deadline och nästa steg först. Välj ett jobb att fortsätta med."
          : lane === "waiting"
            ? "Här ligger väntan och framtida bevakningar. Jobbet flyttas till Att göra när det är dags att följa upp."
            : "Avslag och avslutade processer finns kvar med dokument och historik."}
      </p>
      {lane === "todo" && (
        <label className="job-search">
          Typ av nästa steg
          <select value={workFilter} onChange={(event) => {
            const value = event.target.value;
            if (value === "all" || value === "draft" || value === "followup" || value === "expired") onWorkFilter(value);
          }}>
            <option value="all">Alla arbetsuppgifter ({todo.length})</option>
            <option value="draft">Förberedelser ({drafts.length})</option>
            <option value="followup">Uppföljning och intervjuer ({followups.length})</option>
            <option value="expired">Passerade deadlines ({expiredDrafts.length})</option>
          </select>
        </label>
      )}
      <label className="job-search">
        Sök jobb
        <input
          type="search"
          value={query}
          maxLength={300}
          onChange={(e) => onQuery(e.target.value)}
          placeholder="Tjänst, arbetsgivare eller nästa steg"
        />
      </label>
      <p role="status">
        {visible.length} jobb · {JOB_LANES[lane]}
      </p>
      {!rows.length && (
        <p>
          Spara ett jobb från en länk eller annonstext. Du kan komplettera
          uppgifterna senare.
        </p>
      )}
      {!!rows.length && !visible.length && (
        <div className="application-empty">
          <p>
            {query
              ? "Inga jobb matchar sökningen."
              : lane === "todo"
                ? workFilter === "all" ? "Inget jobb kräver en insats här just nu." : "Inga jobb i det valda arbetssteget."
                : "Inga jobb i det här läget."}
          </p>
          {query && (
            <button className="text-button" onClick={() => onQuery("")}>
              Rensa sökningen
            </button>
          )}
        </div>
      )}
      {!!visible.length && (
        <div className="job-list-heading" aria-hidden="true">
          <span>Jobb</span>
          <span>Status</span>
          <span>Nästa steg</span>
          <span>Datum</span>
          <span>Fortsätt</span>
        </div>
      )}
      <div className="career-cards job-list">
        {visible.map((row) => (
          <article
            className="career-card job-row"
            key={row.application.id}
            aria-label={`${row.application.role} · ${row.application.organization}`}
          >
            <div className="job-row-title">
              <h3>
                <button
                  className="job-title-button"
                  onClick={() => onOpen(row.application)}
                >
                  {row.application.role}
                </button>
              </h3>
              <p>{row.application.organization}</p>
              {expired(row) && <p className="help">Ansökningsdagen har passerat – kontrollera annonsen.</p>}
              {row.application.applicationType === "spontaneous" && (
                <p className="help">Spontanansökan</p>
              )}
              {row.lane !== "closed" && (
                <button
                  type="button"
                  className="text-button job-pick-button"
                  aria-pressed={pickedIds.includes(row.application.id)}
                  disabled={
                    picks.length >= 3 && !pickedIds.includes(row.application.id)
                  }
                  onClick={() => onTogglePick(row.application.id)}
                >
                  {pickedIds.includes(row.application.id)
                    ? "Vald denna vecka"
                    : "Välj till veckan"}
                </button>
              )}
            </div>
            <span className="job-status">
              <span className="sr-only">Status: </span>
              {APPLICATION_STATUSES[row.application.status]}
            </span>
            <p className="job-row-next">
              <span className="job-field-label">Nästa steg</span>
              {row.next}

            </p>
            <p
              className={`job-row-date ${lane === "todo" && row.date && row.date <= boundary.date ? "is-due" : ""}`}
            >
              <span className="job-field-label">
                {lane === "closed"
                  ? "Avslutad"
                  : lane === "waiting"
                    ? "Bevaka från"
                    : row.application.status === "draft" &&
                        row.date === row.application.deadline
                      ? "Sök senast"
                      : "Nästa datum"}
              </span>
              {row.date ||
                (lane === "closed"
                  ? "Datum saknas"
                  : lane === "waiting"
                    ? "Inget datum valt"
                    : "Välj när det passar")}
            </p>
            <div className="job-row-actions">
              <button
                className={
                  lane === "todo" ? "button primary" : "button secondary"
                }
                onClick={() => onPrimary(row)}
              >
                {row.primary}
              </button>
              <button
                className="text-button"
                onClick={() => onMessage(row.application)}
              >
                Klistra in besked
              </button>
              <button
                className="text-button"
                aria-label={`Ta bort jobb: ${row.application.role} · ${row.application.organization}`}
                onClick={() => onRemove(row.application)}
              >
                Ta bort
              </button>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
