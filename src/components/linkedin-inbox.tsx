import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { linkedInJobUrl } from "@/lib/linkedin-import";
import { applicationAdvertisementUrls } from "@/lib/job-identity";
import type { JobApplication } from "@/lib/types";
import type { SavedLinkedInJob } from "../../supabase/functions/_shared/linkedin-saved-snapshot";

type Status = { status: string; last_success_at: string | null };
const statusText: Record<string, string> = {
  authorization: "LinkedIn behöver kopplas om innan synken kan fortsätta.",
  source:
    "LinkedIn kunde inte nås vid senaste försöket. Sparade kort finns kvar.",
  format:
    "LinkedIn skickade uppgifter som inte kunde läsas. Sparade kort finns kvar.",
};

export function LinkedInInbox({
  userId,
  applications,
  dismissedUrls,
  onReview,
}: {
  userId: string;
  applications: JobApplication[];
  dismissedUrls: string[];
  onReview: (job: SavedLinkedInJob) => void;
}) {
  const [rows, setRows] = useState<SavedLinkedInJob[]>([]);
  const [state, setState] = useState<Status | null>(null);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [pending, setPending] = useState("");
  const [visible, setVisible] = useState(25);
  useEffect(() => {
    const client = supabase;
    if (!client || userId === "local") return;
    const controller = new AbortController();
    async function load() {
      if (!client) return;
      const status = await client
        .from("linkedin_saved_sync_state")
        .select("status,last_success_at")
        .eq("user_id", userId)
        .abortSignal(controller.signal)
        .maybeSingle();
      if (status.error) throw status.error;
      const list: SavedLinkedInJob[] = [];
      for (let offset = 0; ; offset += 200) {
        const { data, error } = await client
          .from("linkedin_saved_inbox")
          .select("job_url,role,organization,saved_on")
          .eq("user_id", userId)
          .is("dismissed_at", null)
          .order("imported_at", { ascending: false })
          .order("job_url")
          .range(offset, offset + 199)
          .abortSignal(controller.signal);
        if (error) throw error;
        list.push(...data);
        if (data.length < 200) break;
      }
      if (!controller.signal.aborted) {
        setRows(list);
        setState(status.data);
      }
    }
    void load()
      .catch(() => {
        if (!controller.signal.aborted)
          setError(
            "Inkorgen kunde inte läsas. Kontrollera att LinkedIn-synken är installerad.",
          );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [revision, userId]);

  if (!supabase || userId === "local")
    return (
      <p>Logga in i Veckoverket för att se din privata LinkedIn-inkorg.</p>
    );

  const handled = new Set(
    [
      ...applications.flatMap(applicationAdvertisementUrls),
      ...dismissedUrls,
    ].map(linkedInJobUrl),
  );
  const jobs = rows.filter(
    (row) =>
      linkedInJobUrl(row.job_url) === row.job_url && !handled.has(row.job_url),
  );
  function refresh() {
    setError("");
    setLoading(true);
    setRevision((value) => value + 1);
  }
  async function dismiss(job: SavedLinkedInJob) {
    if (!supabase) return;
    setPending(job.job_url);
    setError("");
    try {
      const result = await supabase
        .from("linkedin_saved_inbox")
        .update({ dismissed_at: new Date().toISOString() })
        .eq("user_id", userId)
        .eq("job_url", job.job_url)
        .select("job_url")
        .single();
      if (result.error) throw result.error;
      setRows((current) =>
        current.filter((entry) => entry.job_url !== job.job_url),
      );
    } catch {
      setError("Jobbet kunde inte döljas. Försök igen.");
    } finally {
      setPending("");
    }
  }

  return (
    <section className="panel stack" aria-label="Inkorgen">
      <h2>Inkorg</h2>
      <p>
        Sparade LinkedIn-jobb. De blir inte ansökningar förrän du väljer att
        spara dem.
      </p>
      <div>
        <button
          type="button"
          className="button secondary"
          onClick={refresh}
          disabled={loading || Boolean(pending)}
        >
          Uppdatera inkorgen
        </button>
      </div>
      {loading && <p role="status">Läser inkorgen…</p>}
      {error && <p role="alert">{error}</p>}
      {state?.last_success_at && (
        <p>
          Senast synkad:{" "}
          {new Date(state.last_success_at).toLocaleString("sv-SE", {
            timeZone: "Europe/Stockholm",
          })}
        </p>
      )}
      {state && statusText[state.status] && (
        <p role="status">{statusText[state.status]}</p>
      )}
      {!loading && !error && !jobs.length && (
        <p>
          {state?.last_success_at
            ? "Inga nya LinkedIn-jobb att gå igenom."
            : "Ingen synk har slutförts ännu."}
        </p>
      )}
      {!!jobs.length && (
        <ul className="stack">
          {jobs.slice(0, visible).map((job) => (
            <li key={job.job_url} className="stack">
              <strong>{job.role || "Sparat LinkedIn-jobb"}</strong>
              <span>
                {[job.organization, job.saved_on && `Sparat: ${job.saved_on}`]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
              <div className="form-actions">
                <button
                  type="button"
                  className="button secondary"
                  onClick={() => onReview(job)}
                >
                  Granska jobb
                </button>
                <a href={job.job_url} target="_blank" rel="noreferrer">
                  Annons på LinkedIn ↗
                </a>
                <button
                  type="button"
                  className="text-button"
                  disabled={Boolean(pending) || loading}
                  onClick={() => void dismiss(job)}
                >
                  Dölj
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {visible < jobs.length && (
        <button
          type="button"
          className="button secondary"
          onClick={() => setVisible((value) => value + 25)}
        >
          Visa fler
        </button>
      )}
    </section>
  );
}
