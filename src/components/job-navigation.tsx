"use client";
import { JobAgent } from "./job-agent";
import { useCvProject } from "./use-cv-project";
import { useRef } from "react";
import type { JobSection, JobWatchView } from "@/lib/use-job-navigation";
import styles from "./job-navigation.module.css";

export function JobNavigationBar({
  tab,
  watchView,
  watchCount,
  shortlistedCount,
  activeCount,
  onWatchView,
  context,
  onSelect,
  back,
  onProfile,
  onImport,
  onMessage,
  onDeadlines,
  onWeek,
  onPass,
}: {
  tab: string;
  watchView?: JobWatchView;
  watchCount?: number;
  shortlistedCount: number;
  activeCount: number;
  onWatchView: (view: JobWatchView) => void;
  context: string;
  onSelect: (tab: JobSection) => void;
  back?: { label: string; onClick: () => void };
  onProfile: () => void;
  onImport: () => void;
  onMessage: () => void;
  onDeadlines: () => void;
  onWeek: () => void;
  onPass: () => void;
}) {
  const { id } = useCvProject();
  const tools = useRef<HTMLDetailsElement>(null);
  const run = (action: () => void) => {
    tools.current?.removeAttribute("open");
    action();
  };
  return (
    <nav className={styles.navigation} aria-label="Navigering i jobbvyn">
      <div
        className={`career-tabs ${styles.tabs}`}
        role="group"
        aria-label="Jobbverktyg"
      >
        <button type="button" className="button secondary" aria-pressed={tab === "watch" && watchView !== "shortlist"} onClick={() => run(() => onWatchView("review"))}>
          Nya jobb{watchCount !== undefined ? " (" + watchCount + ")" : ""}
        </button>
        <button type="button" className="button secondary" aria-pressed={tab === "watch" && watchView === "shortlist"} onClick={() => run(() => onWatchView("shortlist"))}>
          Sparade ({shortlistedCount})
        </button>
        <button type="button" className="button secondary" aria-pressed={tab === "applications" || tab === "deadlines"} onClick={() => run(() => onSelect("applications"))}>
          Mina jobb<span className="sr-only">, {activeCount} pågående</span>
        </button>
      </div>
      <div className={styles.context}>
        <div className={styles.location}>
          {back && (
            <button
              type="button"
              className="text-button"
              aria-label={back.label}
              onClick={back.onClick}
            >
              <span aria-hidden="true">← </span>
              {back.label}
            </button>
          )}
          {!back && <JobAgent id={id} />}
          {["watch", "applications"].includes(tab) && <button className="button primary" onClick={() => run(onPass)}>Jobbsökarpass</button>}

          <span aria-current="location" hidden className={styles.contextLabel}>
            {context}
          </span>
        </div>
        <details ref={tools} className={styles.tools}>
          <summary>Fler verktyg</summary>
          <div className={styles.menu}>
            <button type="button" className="text-button" aria-pressed={tab === "report"} onClick={() => run(() => onSelect("report"))}>Rapportunderlag</button>
            <button
              type="button"
              className="text-button"
              onClick={() => run(onProfile)}
            >
              CV för jobbmatchning
            </button>
            <button
              type="button"
              className="text-button"
              onClick={() => run(onImport)}
            >
              Importera flera LinkedIn-jobb
            </button>
            <button
              type="button"
              className="text-button"
              onClick={() => run(onMessage)}
            >
              Klistra in besked utan valt jobb
            </button>
            <button
              type="button"
              className="text-button"
              onClick={() => run(onDeadlines)}
            >
              Deadlines och planering
            </button>
            <button
              type="button"
              className="text-button"
              onClick={() => run(onWeek)}
            >
              Till veckans arbete →
            </button>
          </div>
        </details>
      </div>
    </nav>
  );
}
