"use client";
import { useEffect, useId, useState } from "react";
import type { AppData, JobApplication } from "@/lib/types";
import { today } from "@/lib/date";
import {
  ACTIVITY_REPORT_URL,
  reportActivityLabel,
  activityReport,
  activityReportCsv,
  activityReportText,
  applicationSentDate,
  chooseReportRow,
  previousReportMonth,
  reportMonthLabel,
  reportMonthOffset,
  saveReportApplicationDetails,
  type ReportRow,
} from "@/lib/activity-report";
import { Modal } from "./modal";
import styles from "./activity-report.module.css";

export function ActivityReportView({
  data,
  month: savedMonth,
  onMonth,
  onChange,
  onEditing,
  onApplication,
  onSpontaneous,
}: {
  data: AppData;
  month?: string;
  onMonth: (month: string) => void;
  onChange: (data: AppData, base: AppData) => void;
  onEditing: (editing: boolean) => void;
  onApplication: (id: string) => void;
  onSpontaneous: () => void;
}) {
  const current = today();
  const month =
    savedMonth && savedMonth <= current.slice(0, 7)
      ? savedMonth
      : previousReportMonth(current);
  const report = activityReport(data, month, current);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [showText, setShowText] = useState(false);
  const [editing, setEditing] = useState<JobApplication | null>(null);
  const [date, setDate] = useState("");
  const [location, setLocation] = useState("");
  const dateId = useId(),
    locationId = useId(),
    textId = useId();
  useEffect(() => {
    onEditing(Boolean(editing));
    return () => onEditing(false);
  }, [editing, onEditing]);
  const jobs = report.rows.filter((row) => row.kind === "job");
  const interviews = report.rows.filter((row) => row.kind === "interview");
  const other = report.rows.filter(
    (row) => row.kind !== "job" && row.kind !== "interview",
  );
  const selected = report.rows.filter((row) => row.included);
  const missingLocation = selected.filter(
    (row) => row.kind === "job" && !row.location,
  ).length;
  const text = activityReportText(report);
  const changeMonth = (value: string) => {
    if (!value) return;
    try {
      reportMonthOffset(value, 0);
      if (value > current.slice(0, 7))
        throw new Error("Välj denna månad eller en tidigare månad.");
      onMonth(value);
      setError("");
      setMessage("");
      setShowText(false);
    } catch (issue) {
      setError(
        issue instanceof Error ? issue.message : "Månaden kunde inte väljas.",
      );
    }
  };
  const edit = (app: JobApplication) => {
    setEditing(app);
    setDate(applicationSentDate(app) ?? "");
    setLocation(app.location ?? "");
    setError("");
  };
  const closeEditor = () => {
    setEditing(null);
    setError("");
  };
  const row = (item: ReportRow) => (
    <article
      key={item.key}
      className={`career-card ${styles.row}`}
      aria-label={`${item.date} · ${item.title} · ${item.organization}`}
    >
      <label className={styles.select}>
        <input
          type="checkbox"
          checked={item.included}
          aria-label={`Ta med ${item.title} · ${item.organization} · ${item.date}`}
          onChange={(event) => {
            try {
              onChange(chooseReportRow(data, item, event.target.checked), data);
              setError("");
              setMessage("");
            } catch (issue) {
              setError(
                issue instanceof Error
                  ? issue.message
                  : "Valet kunde inte sparas.",
              );
            }
          }}
        />
        <span>
          <span className={styles.date}>
            {item.date} · {reportActivityLabel(item)}
          </span>
          <strong>{item.title}</strong>
        </span>
      </label>
      {item.organization && <p>{item.organization}</p>}
      {item.kind === "job" && <p>Arbetsort: {item.location || "Ej ifylld"}</p>}
      <p className="help">{item.source}</p>
      <div className="career-actions">
        {item.applicationId && (
          <button
            className="text-button"
            onClick={() => onApplication(item.applicationId!)}
          >
            Öppna ansökan
          </button>
        )}
        {item.url && (
          <a href={item.url} target="_blank" rel="noopener noreferrer">
            Öppna annons
          </a>
        )}
        {item.applicationId && (
          <button
            className="text-button"
            onClick={() => {
              const application = data.applications?.find(
                (app) => app.id === item.applicationId,
              );
              if (application) edit(application);
            }}
          >
            Ändra datum och ort
          </button>
        )}
      </div>
    </article>
  );
  return (
    <section
      className="stack"
      aria-label="Rapportunderlag till Arbetsförmedlingen"
    >
      <div>
        <h2>Rapportunderlag</h2>
        <p>
          Granska månadens aktiviteter och ta med underlaget till
          Arbetsförmedlingen.
        </p>
        <button className="button secondary" onClick={onSpontaneous}>
          Registrera spontanansökan
        </button>
      </div>
      <div className={styles.month}>
        <button
          className="button secondary"
          aria-label="Föregående rapportmånad"
          onClick={() => changeMonth(reportMonthOffset(month, -1))}
        >
          ←
        </button>
        <label>
          Rapportmånad
          <input
            type="month"
            max={current.slice(0, 7)}
            value={month}
            onChange={(event) => changeMonth(event.target.value)}
          />
        </label>
        <button
          className="button secondary"
          aria-label="Nästa rapportmånad"
          disabled={month >= current.slice(0, 7)}
          onClick={() => changeMonth(reportMonthOffset(month, 1))}
        >
          →
        </button>
      </div>
      <p className={styles.period}>
        <strong>{reportMonthLabel(month)}</strong> · {report.start}–{report.end}
        <br />
        Rapporteras 1–14 {reportMonthLabel(report.reportingMonth)}.
      </p>
      <dl className={styles.totals}>
        <div>
          <dt>Sökta jobb</dt>
          <dd>{jobs.length}</dd>
        </div>
        <div>
          <dt>Intervjuer</dt>
          <dd>{interviews.length}</dd>
        </div>
        <div>
          <dt>Övrigt</dt>
          <dd>{other.length}</dd>
        </div>
      </dl>
      <div className="career-card stack">
        <p>
          <strong>{selected.length} aktiviteter valda till underlaget.</strong>{" "}
          Sökta jobb och genomförda intervjuer är förvalda. Välj vilka övriga
          aktiviteter som ska följa med.
        </p>
        {missingLocation > 0 && (
          <p>
            {missingLocation} valda jobb saknar arbetsort. Du kan komplettera
            den via Ändra datum och ort.
          </p>
        )}
        <div className="career-actions">
          <button
            className="button primary"
            disabled={!selected.length}
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(text);
                setMessage("Underlaget är kopierat.");
              } catch {
                setShowText(true);
                setMessage("Markera och kopiera texten nedan.");
              }
            }}
          >
            Kopiera underlag
          </button>
          <button
            className="button secondary"
            disabled={!selected.length}
            onClick={() => {
              const url = URL.createObjectURL(
                new Blob([activityReportCsv(report)], {
                  type: "text/csv;charset=utf-8",
                }),
              );
              const link = document.createElement("a");
              link.href = url;
              link.download = `veckoverket-aktivitetsunderlag-${month}.csv`;
              link.click();
              URL.revokeObjectURL(url);
            }}
          >
            Ladda ner CSV
          </button>
          <a
            className="button secondary"
            href={ACTIVITY_REPORT_URL}
            target="_blank"
            rel="noopener noreferrer"
          >
            Öppna Arbetsförmedlingen
          </a>
        </div>
        <button
          className="text-button"
          onClick={() => setShowText((value) => !value)}
        >
          {showText ? "Dölj textunderlag" : "Visa text att kopiera"}
        </button>
        {showText && (
          <div>
            <label htmlFor={textId}>Textunderlag</label>
            <textarea
              id={textId}
              rows={12}
              readOnly
              value={text}
              onFocus={(event) => event.target.select()}
            />
          </div>
        )}
        <p className="help">
          Underlaget bygger på uppgifter sparade i Veckoverket. Planerade eller
          överhoppade pass räknas inte som genomförda. Behöver du rapportera
          fler aktiviteter lägger du till dem hos Arbetsförmedlingen.
        </p>
      </div>
      {message && <p role="status">{message}</p>}
      {error && !editing && <p role="alert">{error}</p>}
      {report.undated.length > 0 && (
        <details className="career-card stack">
          <summary>
            Komplettera ansökningsdatum ({report.undated.length})
          </summary>
          <p>
            De här ansökningarna saknar ett säkert skickatdatum eller har ett
            framtida datum. De ingår inte i månadens antal. Ange när du faktiskt
            skickade ansökan; registreringsdatum och sista ansökningsdag används
            inte som ersättning.
          </p>
          <ul className={styles.undated}>
            {report.undated.map((app) => (
              <li key={app.id}>
                <strong>
                  {app.role} · {app.organization}
                </strong>
                <button
                  className="button secondary"
                  onClick={() => edit(app)}
                  aria-label={`Ange datum och ort för ${app.role} · ${app.organization}`}
                >
                  Ange datum och ort
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
      <section className="stack" aria-label="Sökta jobb">
        <h3>Sökta jobb ({jobs.length})</h3>
        {jobs.length ? (
          jobs.map(row)
        ) : (
          <p>
            Inga sökta jobb med bekräftat datum registrerade för månaden.
            Kontrollera om ansökningsdatum behöver kompletteras.
          </p>
        )}
      </section>
      <section className="stack" aria-label="Genomförda intervjuer">
        <h3>Genomförda intervjuer ({interviews.length})</h3>
        {interviews.length ? (
          interviews.map(row)
        ) : (
          <p>Inga genomförda intervjuer registrerade för månaden.</p>
        )}
      </section>
      <section className="stack" aria-label="Övriga aktiviteter att granska">
        <h3>Övriga aktiviteter att granska ({other.length})</h3>
        <p className="help">
          Kontaktlogg, genomförda uppföljningar och pass för jobbsök,
          nätverkande och kompetensutveckling. Markera de aktiviteter som är
          relevanta för din rapport. Privata anteckningar följer inte med.
        </p>
        {other.length ? (
          other.map(row)
        ) : (
          <p>
            Inga ytterligare genomförda aktiviteter registrerade för månaden.
          </p>
        )}
      </section>
      {editing && (
        <Modal
          title="Ansökningsdatum och ort"
          description={`${editing.role} · ${editing.organization}`}
          onClose={closeEditor}
        >
          <form
            className="stack"
            onSubmit={(event) => {
              event.preventDefault();
              try {
                onChange(
                  saveReportApplicationDetails(
                    data,
                    editing.id,
                    date,
                    location,
                  ),
                  data,
                );
                setEditing(null);
                setError("");
                setMessage("Ansökningsuppgifterna är sparade.");
              } catch (issue) {
                setError(
                  issue instanceof Error
                    ? issue.message
                    : "Uppgifterna kunde inte sparas.",
                );
              }
            }}
          >
            <label htmlFor={dateId}>Ansökan skickad</label>
            <input
              id={dateId}
              type="date"
              required
              max={current}
              value={date}
              onChange={(event) => setDate(event.target.value)}
            />
            <p className="help">
              Datumet då du faktiskt skickade ansökan. Du kan komplettera ett
              äldre datum här.
            </p>
            <label htmlFor={locationId}>Arbetsort</label>
            <input
              id={locationId}
              maxLength={200}
              value={location}
              onChange={(event) => setLocation(event.target.value)}
              placeholder="Till exempel Stockholm eller distans"
            />
            {error && <p role="alert">{error}</p>}
            <div className="career-actions">
              <button className="button primary">Spara rapportuppgifter</button>
              <button
                type="button"
                className="button secondary"
                onClick={closeEditor}
              >
                Avbryt
              </button>
            </div>
          </form>
        </Modal>
      )}
    </section>
  );
}
