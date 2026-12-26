"use client";
import { JobCardSummary } from "./job-card-summary";
import { JobAgent } from "./job-agent";
import { useCvProject } from "./use-cv-project";
import { useEffect, useState } from "react";
import { today, uid } from "@/lib/date";
import type {
  JobApplication,
  JobSearchData,
  JobWatchDecision,
} from "@/lib/types";
import { appPath } from "@/lib/app-path";
import { jobUrlKey } from "@/lib/job-ad-url";
import { applicationAdvertisementUrls } from "@/lib/job-identity";
import {
  JOB_WATCH_SOURCES,
  JOB_WATCH_PROFILE,
  isStockholmLocation,
  type JobWatchFeed,
  type JobWatchJob,
} from "@/lib/job-watch-config";
import {
  parseJobWatchFeed,
  uniqueWatchJobs,
  watchJobUrls,
} from "@/lib/job-watch-feed";
import { orderedJobReviews } from "@/lib/job-review";
import { decisionForJob, DISMISSAL_REASONS } from "@/lib/job-search";
import {
  JobRequirements,
  type JobRequirementCheckHandler,
} from "./job-requirements";
import type { JobWatchView } from "@/lib/use-job-navigation";

const key = (url: string) => jobUrlKey(url) ?? "";
const localTime = (value: string) =>
  new Date(value).toLocaleString("sv-SE", { timeZone: "Europe/Stockholm" });
export function JobWatch({
  focus = false,
  applications,
  dismissedUrls,
  onSave,
  onShortlist,
  onOrder,
  onCount,
  onDismiss,
  onRestore,
  jobSearch,
  onClearDecision,
  onDismissalReason,
  onProfile,
  onCheck,
  view,
  onView,
}: {
  focus?: boolean;
  applications: JobApplication[];
  dismissedUrls: string[];
  onSave: (job: JobApplication) => void;
  onShortlist: (job: JobWatchJob) => void;
  onOrder: (urls: string[]) => void;
  onCount: (count: number) => void;
  onDismiss: (job: JobWatchJob) => void;
  onRestore: (url?: string) => void;
  jobSearch?: JobSearchData;
  onClearDecision: (url: string) => void;
  onDismissalReason: (url: string, reason?: JobWatchDecision["reason"]) => void;
  onProfile: () => void;
  onCheck: JobRequirementCheckHandler;
  view: JobWatchView;
  onView: (view: JobWatchView) => void;
}) {
  const [feed, setFeed] = useState<JobWatchFeed | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const [currentDate, setCurrentDate] = useState(today);
  const [lastSelected, setLastSelected] = useState<string | null>(null);
  const [screened, setScreened] = useState(0);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [decisionMessage, setDecisionMessage] = useState("");
  const excludedSelected = view === "excluded";
  const showShortlist = view === "shortlist";
  useEffect(() => {
    const timer = setInterval(() => setCurrentDate(today()), 60000);
    return () => clearInterval(timer);
  }, []);
  const [legacyHidden, setLegacyHidden] = useState<string[]>([]);
  const [lastDismissed, setLastDismissed] = useState<{
    url: string;
    title: string;
  } | null>(null);
  useEffect(() => {
    try {
      const saved: unknown = JSON.parse(
        localStorage.getItem("veckoverket-job-watch-hidden") || "[]",
      );
      if (Array.isArray(saved))
        setLegacyHidden(
          saved.filter(
            (v): v is string =>
              typeof v === "string" && v.length <= 2048 && !!jobUrlKey(v),
          ),
        );
    } catch {}
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    const read = async (url: string) => {
      const response = await fetch(url, {
        cache: "no-store",
        signal: controller.signal,
        credentials: "omit",
        referrerPolicy: "no-referrer",
      });
      if (!response.ok) throw new Error("Jobbspaningen kunde inte hämtas.");
      return parseJobWatchFeed(await response.json());
    };
    read(
      "https://raw.githubusercontent.com/andyCDN/Veckoverket/main/public/jobbspaning.json?t=" +
        Date.now(),
    )
      .catch((error) => {
        if (controller.signal.aborted) throw error;
        return read(appPath("/jobbspaning.json"));
      })
      .then((value) => {
        if (!controller.signal.aborted) {
          setFeed(value);
          setError("");
        }
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setError("Jobbspaningen kunde inte hämtas. Försök igen.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [reload]);
  const { id } = useCvProject();
  const seen = new Set(
    applications.flatMap(applicationAdvertisementUrls).map(key),
  );
  const hidden = new Set([...dismissedUrls, ...legacyHidden].map(key));
  const candidates = uniqueWatchJobs((feed?.jobs ?? []).filter(j => isStockholmLocation(j.location))).filter(
    (j) =>
      (!j.deadline || j.deadline >= currentDate) &&
      !watchJobUrls(j).some(
        (url) => seen.has(key(url)) || hidden.has(key(url)),
      ),
  );
  const decisions = jobSearch?.decisions ?? [];
  const selected = decisions.filter(
    (decision) => decision.kind === "shortlisted" &&
      ![decision.url, ...decision.additionalUrls].some(
        (url) => seen.has(key(url)) || hidden.has(key(url)),
      ),
  );
  const shortlistedJobs = selected.map((decision): JobWatchJob =>
    candidates.find((job) => decisionForJob([decision], watchJobUrls(job))) ??
    { ...decision, location: "", summary: "" },
  );
  const decisionKey = (job: JobWatchJob) => key(decisionForJob(selected, watchJobUrls(job))?.url ?? job.url);
  const manualOrder = jobSearch?.shortlistOrder ?? [];
  const rank = (job: JobWatchJob) => {
    const index = manualOrder.indexOf(decisionKey(job));
    return index < 0 ? 1001 : index;
  };
  const shortlist = orderedJobReviews(shortlistedJobs, applications, jobSearch)
    .sort((a, b) => rank(a.job) - rank(b.job));
  const startJob = (j: JobWatchJob) => onSave({
                  id: uid(),
                  role: j.role,
                  organization: j.organization,
                  location: j.location.slice(0, 200),
                  status: "draft",
                  deadline: j.deadline,
                  nextAction: "Förbered ansökan",
                  nextActionKind: "task",
                  nextActionOwner: "Jag",
                  followUpDate: "",
                  notes: j.summary.slice(0, 4000),
                  advertisement: {
                    url: j.url,
                    text: j.text ?? "",
                    ...(j.additionalUrls?.length
                      ? { additionalUrls: j.additionalUrls }
                      : {}),
                    ...(j.applicationUrl
                      ? { applicationUrl: j.applicationUrl }
                      : {}),
                  },
                });
  const move = (index: number, offset: number) => {
    const urls = shortlist.map(({ job }) => decisionKey(job));
    const other = index + offset;
    if (other < 0 || other >= urls.length) return;
    [urls[index], urls[other]] = [urls[other], urls[index]];
    setPosition(other);
    onOrder(urls);
  };
  const visible = candidates.filter((job) => {
    const decision = decisionForJob(decisions, watchJobUrls(job));
    return decision?.kind !== "shortlisted";
  });
  const deferred = decisions.filter(
    (decision) =>
      decision.kind === "later" &&
      (!decision.deadline || decision.deadline >= currentDate) &&
      ![decision.url, ...decision.additionalUrls].some(
        (url) => seen.has(key(url)) || hidden.has(key(url)),
      ) &&
      !candidates.some((job) => decisionForJob([decision], watchJobUrls(job))),
  );
  const reviewed = orderedJobReviews(visible, applications, jobSearch);
  const returning = reviewed.filter(({ job }) => {
    const decision = decisionForJob(decisions, watchJobUrls(job));
    return decision?.kind === "later";
  });
  // An explicit return date takes precedence over automatic filtering.
  const excluded = reviewed.filter(
    (row) => row.review.kind === "outside" && !returning.includes(row),
  );
  const showExcluded = excludedSelected && excluded.length > 0;
  const toReview = reviewed.filter((row) => !excluded.includes(row));
  useEffect(() => { if (!loading && feed) onCount(toReview.length); }, [loading, feed, toReview.length, onCount]);
  const queue = showExcluded ? excluded : [...returning, ...toReview.filter(row => !returning.includes(row))];
  const [position, setPosition] = useState(0);
  const selectedIndex = Math.min(position, Math.max(0, shortlist.length - 1));
  const showing = showShortlist ? shortlist.slice(selectedIndex, selectedIndex + 1) : queue.slice(0, 1);
  const shownUrl = showing[0]?.job.url;
  useEffect(() => {
    if (focus) document.getElementById("job-focus")?.scrollTo(0, 0);
  }, [focus, shownUrl]);
  const current = queue[0]?.job;
  const decide = (job: JobWatchJob, interested: boolean) => {
    if (interested) {
      onShortlist(job);
      setLastSelected(job.url);
      setLastDismissed(null);
      setDecisionMessage(job.role + " har lagts i Sparade jobb.");
    } else {
      onDismiss(job);
      setLastSelected(null);
      setLastDismissed({ url: job.url, title: job.role + " · " + job.organization });
      setDecisionMessage("");
    }
    if (!showShortlist) setScreened(n => n + 1);
    setDetailsOpen(false);
  };
  useEffect(() => {
    if (showShortlist || loading || !current) return;
    const keyboard = (event: KeyboardEvent) => {
      const target = event.target;
      if (document.querySelector("dialog[open], [role=dialog]") || event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
        (target instanceof HTMLElement && (target.closest("input, textarea, select, button, a, summary, [contenteditable=true], [role=dialog]") || target.isContentEditable))) return;
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        decide(current, event.key === "ArrowRight");
      }
    };
    window.addEventListener("keydown", keyboard);
    return () => window.removeEventListener("keydown", keyboard);
  });
  return (
    <section className="job-workspace stack" aria-label="Jobbspaning">
      {!focus && <>
      <div className="job-toolbar">
        <div>
          <h2>{showShortlist ? "Sparade jobb" : showExcluded ? "Bortsorterade jobb" : "Nya jobb"}</h2>
          <p>
            {feed?.updatedAt
              ? "Senast uppdaterad: " + localTime(feed.updatedAt)
              : "Ingen rapport publicerad ännu."}
          </p>
        </div>
        <div className="career-actions">
          <button className="text-button" onClick={onProfile}>
            CV för jobbmatchning
          </button>
          <button
            className="button secondary"
            disabled={loading}
            onClick={() => {
              setLoading(true);
              setReload((v) => v + 1);
            }}
          >
            Uppdatera
          </button>
        </div>
      </div>

      {feed?.sources?.some((source) => source.status === "error") && (
        <p role="status">
          En annonskälla kunde inte uppdateras. Se Källor och sökurval.
        </p>
      )}
      </>}
      {loading && <p role="status">Hämtar jobb…</p>}
      {error && <p role="alert">{error}</p>}
      {decisionMessage && <p role="status">{decisionMessage}</p>}
      {lastDismissed && hidden.has(key(lastDismissed.url)) && (
        <div role="status">
          <p>{lastDismissed.title} har valts bort.</p>
          <button
            className="text-button"
            onClick={() => {
              onRestore(lastDismissed.url);
              setLastDismissed(null);
              setScreened(n => Math.max(0, n - 1));
            }}
          >
            Ångra bortval
          </button>
          <details><summary>Ange orsak</summary><label className="job-dismissal-reason">
            Orsak till bortval (valfritt)
            <select
              value={
                decisionForJob(decisions, [lastDismissed.url])?.reason ?? ""
              }
              onChange={(event) =>
                onDismissalReason(
                  lastDismissed.url,
                  (event.target.value ||
                    undefined) as JobWatchDecision["reason"],
                )
              }
            >
              <option value="">Ingen orsak vald</option>
              {Object.entries(DISMISSAL_REASONS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label></details>
        </div>
      )}
      {lastSelected && <div role="status"><button className="text-button" onClick={() => { onClearDecision(lastSelected); setLastSelected(null); setScreened(n => Math.max(0, n - 1)); setDecisionMessage("Valet är ångrat."); }}>Ångra senaste urval</button></div>}
      {!focus && <>
      {deferred.length > 0 && (
        <details className="career-card job-deferred">
          <summary>Tidigare uppskjutna annonser som saknas ({deferred.length})</summary>
          <ul>
            {deferred.map((decision) => {
              const job = candidates.find((job) =>
                decisionForJob([decision], watchJobUrls(job)),
              );
              return (
                <li key={decision.url}>
                  <p>
                    <strong>{decision.role}</strong> · {decision.organization}
                  </p>
                  <p>
                    Återkommer {decision.revisitOn}
                    {decision.deadline
                      ? ` · Sök senast ${decision.deadline}`
                      : ""}
                  </p>
                  {!job && (
                    <p className="help">
                      Annonsen finns inte i senaste hämtningen. Kontrollera
                      annonslänken innan du går vidare.
                    </p>
                  )}
                  <div className="career-actions">
                    <button
                      className="button secondary"
                      onClick={() => {
                        if (job) {
                          onClearDecision(decision.url);
                          setDecisionMessage(
                            `${decision.role} visas bland träffarna igen.`,
                          );
                        } else {
                          onShortlist({ ...decision, location: "", summary: "" });
                          setDecisionMessage("Annonsen saknas i senaste hämtningen och har lagts i ditt urval för kontroll.");
                          onView("shortlist");
                        }
                      }}
                    >
                      {job ? "Bedöm nu" : "Lägg i sparade jobb"}
                    </button>
                    <a
                      href={decision.url}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Öppna annons
                    </a>
                  </div>
                </li>
              );
            })}
          </ul>
        </details>
      )}
      </>}
      {!loading && (
        <div className="job-review-overview stack">
        {!focus && <>
          <div className="career-actions" role="group" aria-label="Visa jobbträffar">
            {showExcluded && <button className="text-button" onClick={() => onView("review")}>Till nya jobb</button>}
            {!showShortlist && excluded.length > 0 && <button className="text-button" aria-pressed={showExcluded} onClick={() => onView("excluded")}>Bortsorterade ({excluded.length})</button>}
          </div>
        </>}
          {!showShortlist && (
            <>
          {!focus && <>
              <p role="status"><strong>{queue.length} kvar att bedöma</strong> · {screened} bedömda i detta pass · {shortlist.length} sparade</p>
              {screened + queue.length > 0 && <progress aria-label="Sållningsframsteg" value={screened} max={screened + queue.length} style={{width: "100%"}} />}
          </>}

              {!queue.length && <div className="career-card stack"><h3>Inga fler jobb i kön</h3>{shortlist.length > 0 && <button className="button primary" onClick={() => onView("shortlist")}>Gå till sparade jobb</button>}</div>}
            </>
          )}
        {showShortlist && !shortlist.length && <p>Inga fler sparade jobb.</p>}
        {showShortlist && !shortlist.length && <button className="button secondary" onClick={() => onView("review")}>Visa nya jobb</button>}
        </div>
      )}
      {showing.map(({ job: j, review }) => (
        <article
          key={j.url}
          className="career-card stack"
          aria-label={`${j.role} · ${j.organization}`}
        >
          <h3>{showShortlist ? "Sparad · " : ""}{j.role}</h3>
          {showShortlist && !focus && <details><summary>Ändra ordning</summary><div className="career-actions">
            <button type="button" className="text-button" disabled={selectedIndex === 0} onClick={() => move(selectedIndex, -1)} aria-label={"Flytta upp " + j.role}>↑ Flytta upp</button>
            <button type="button" className="text-button" disabled={selectedIndex === shortlist.length - 1} onClick={() => move(selectedIndex, 1)} aria-label={"Flytta ned " + j.role}>↓ Flytta ned</button>
          </div></details>}
          {showShortlist && !candidates.includes(j) && <p className="help">Annonsen finns inte i senaste hämtningen. Kontrollera originallänken innan du går vidare.</p>}
          {showShortlist && j.deadline && j.deadline < currentDate && <p className="help">Sista ansökningsdag har passerat.</p>}
          <p>{j.organization}{j.location ? " · " + j.location : ""}</p>
          <p>
            {j.deadline
              ? "Sök senast " + j.deadline
              : "Sista ansökningsdag saknas"}
          </p>
          <JobCardSummary text={j.text} summary={j.summary} />
          {j.text && (
            <JobRequirements
              text={j.text}
              jobKeys={watchJobUrls(j)}
              profile={jobSearch?.cvProfile}
              onCheck={(...args) => {
                const issue = onCheck(...args);
                if (!issue)
                  setDecisionMessage(
                    args[2] === "missing" && args[1].kind === "required"
                      ? showShortlist ? "Bedömningen är sparad. Ditt manuella urval finns kvar." : "Bedömningen är sparad. Jobb med obligatoriska krav utan CV-stöd finns under Bortsorterade."
                      : "Kravbedömningen är sparad.",
                  );
                return issue;
              }}
              onProfile={onProfile}
            />
          )}
          {decisionForJob(decisions, watchJobUrls(j))?.kind === "later" && <p className="job-review-reason">Tidigare uppskjuten · dags att bedöma igen.</p>}
          <details open={showShortlist ? undefined : detailsOpen} onToggle={event => { if (!showShortlist) setDetailsOpen(event.currentTarget.open); }}>
            <summary>Visa matchning och fler krav</summary>
          <p className="job-review-reason">
            <strong>
              {showExcluded
                ? "Automatiskt bortsorterat"
                : review.kind === "priority"
                  ? "Därför lyfts jobbet fram"
                  : review.kind === "possible"
                    ? "Behöver granskas närmare"
                    : review.kind === "incomplete"
                      ? "Underlag saknas"
                      : "Utanför sökinriktningen"}
              :
            </strong>{" "}
            {review.reason}
          </p>

            {j.sourceId && <p>{JOB_WATCH_SOURCES.find(source => source.id === j.sourceId)?.name}</p>}
          {review.preference && <p>{review.preference}</p>}
          {review.interest && <p>{review.interest}</p>}

          {review.evidence ? (
            <blockquote className="job-review-evidence">
              {review.evidence}
            </blockquote>
          ) : (
            review.kind === "incomplete" && j.summary && <p>{j.summary}</p>
          )}
          {review.concerns.map((concern) => (
            <p key={concern}>{concern}</p>
          ))}
          {!!review.requirements.length && (
            <details className="job-review-requirements">
              <summary>Utvalda krav ur annonsen</summary>
              {review.requirements.some((item) => item.kind === "required") && (
                <>
                  <h4>Angivna krav</h4>
                  <ul>
                    {review.requirements
                      .filter((item) => item.kind === "required")
                      .slice(0, 6)
                      .map((item) => (
                        <li key={item.text}>{item.text}</li>
                      ))}
                  </ul>
                </>
              )}
              {review.requirements.some(
                (item) => item.kind === "preferred",
              ) && (
                <>
                  <h4>Meriterande</h4>
                  <ul>
                    {review.requirements
                      .filter((item) => item.kind === "preferred")
                      .slice(0, 3)
                      .map((item) => (
                        <li key={item.text}>{item.text}</li>
                      ))}
                  </ul>
                </>
              )}
            </details>
          )}
          <div className="career-actions">
            {(!j.deadline || j.deadline >= currentDate) && <button className="text-button" onClick={() => startJob(j)}>Fortsätt manuellt</button>}
            {showShortlist && <button className="text-button" onClick={() => {
              onClearDecision(j.url);
              setDecisionMessage(j.role + " har tagits bort från urvalet.");
            }}>Till nya jobb</button>}

          </div>
          </details>
          <div className="career-actions">
            <button type="button" className="text-button" onClick={() => decide(j, false)}>← Välj bort</button>
            {!showShortlist && <button type="button" className="button secondary" onClick={() => decide(j, true)}>Spara →</button>}
            {(!j.deadline || j.deadline >= currentDate) && (
              <JobAgent id={id} source={j.url} primary label="Sök nu" onStart={() => startJob(j)} />
            )}
            <a className="text-button" href={j.url} target="_blank" rel="noopener noreferrer">Läs annonsen ↗</a>
          </div>
          {showShortlist && shortlist.length > 1 && <div className="career-actions">
            <button className="text-button" onClick={() => setPosition((selectedIndex + shortlist.length - 1) % shortlist.length)}>← Föregående</button>
            <span>{selectedIndex + 1} av {shortlist.length}</span>
            <button className="text-button" onClick={() => setPosition((selectedIndex + 1) % shortlist.length)}>Nästa →</button>
          </div>}
        </article>
      ))}
      {!focus && <>
      {!!feed?.sources?.length && (
        <details className="career-card">
          <summary>Källor och sökurval</summary>
          <p>{JOB_WATCH_PROFILE}</p>
          <p>
            Källorna kontrolleras automatiskt varje dag. Uppdatera hämtar
            senaste resultatet.
          </p>
          <ul>
            {feed.sources.map((source) => {
              const info = JOB_WATCH_SOURCES.find((s) => s.id === source.id)!;
              return (
                <li key={source.id}>
                  <a href={info.url} target="_blank" rel="noopener noreferrer">
                    {info.name}
                  </a>
                  {source.status === "ok"
                    ? ` · ${source.count} annonser efter källfilter · kontrollerad ${localTime(source.checkedAt)}`
                    : source.lastSuccessfulAt
                      ? ` · kunde inte uppdateras · visar senaste lyckade hämtningen från ${localTime(source.lastSuccessfulAt)}`
                      : " · kunde inte hämtas ännu"}
                </li>
              );
            })}
          </ul>
        </details>
      )}
      {!!hidden.size && (
        <button
          className="text-button"
          onClick={() => {
            onRestore();
            setLegacyHidden([]);
            setLastDismissed(null);
            try {
              localStorage.removeItem("veckoverket-job-watch-hidden");
            } catch {}
          }}
        >
          Visa bortvalda jobb igen ({hidden.size})
        </button>
      )}
      </>}
    </section>
  );
}


