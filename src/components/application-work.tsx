"use client";
import { useCvProject } from "./use-cv-project";
import { FinalCvReview } from "./final-cv-review";
import { useEffect, useRef, useState } from "react";
import type { JobApplication } from "@/lib/types";
import { applicationStage } from "@/lib/application-flow";
import { documentUrl } from "@/lib/application-materials";
import { CV_AGENT_URL, cvAgentPrompt } from "@/lib/cv-agent";
import { applicationAdvertisementUrls } from "@/lib/job-identity";
import { today } from "@/lib/date";

export function ApplicationWork({
  application,
  onUpdate,
  onSent,
  onMaterials,
  onFollowUp,
  onNextStep,
  nextStep,
}: {
  application: JobApplication;
  onUpdate: (
    action: "cv-ready" | "application-opened",
    cvUrl?: string,
  ) => string | undefined;
  onSent: () => void;
  onMaterials: () => void;
  onFollowUp: () => void;
  onNextStep: () => void;
  nextStep?: {
    title: string;
    date: string;
    owner: string;
    kind?: "task" | "waiting";
  };
}) {
  const stage = applicationStage(application);
  const task =
    stage === "waiting" && nextStep && nextStep.kind !== "waiting"
      ? nextStep
      : undefined;
  const root = useRef<HTMLElement>(null),
    external = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const restore = () =>
      requestAnimationFrame(() => {
        const target = external.current;
        if (!target) return;
        if (
          document.activeElement === document.body ||
          document.activeElement?.matches('a[href="#main-content"]')
        ) {
          const next = target.isConnected
            ? target
            : root.current?.querySelector<HTMLElement>(
                ".application-work-focus .button.primary",
              );
          next?.focus({ preventScroll: true });
        }
        external.current = null;
      });
    window.addEventListener("focus", restore);
    return () => window.removeEventListener("focus", restore);
  }, []);
  const [cvUrl, setCvUrl] = useState(
    application.materials?.find((material) => material.kind === "cv")?.url ??
      "",
  );
  const [message, setMessage] = useState(""),
    [error, setError] = useState("");
  useEffect(() => {
    setMessage("");
    setError("");
  }, [stage]);
  const { home, direct } = useCvProject(application.advertisement?.url);
  const prompt = cvAgentPrompt(
    application,
    application.advertisement?.text ?? "",
  );
  const applicationUrl = documentUrl(
    application.advertisement?.applicationUrl ||
      application.advertisement?.url ||
      "",
  );
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(prompt);
      setMessage(
        "Underlaget är kopierat. Klistra in det i ChatGPT för att starta ansökningsagenten. Jobbet ligger kvar här när du återvänder.",
      );
    } catch {
      setMessage(
        "Kopiera texten under Annons och dokument → Visa CV-underlag och klistra in den i ChatGPT. Jobbet ligger kvar här.",
      );
    }
  };
  const waiting = stage === "waiting";
  const opened = stage === "send";
  const canWrite = Boolean(direct || application.advertisement?.text.trim() || application.advertisement?.url);
  const writeFirst = !opened && stage !== "apply" && canWrite;
  return (
    <section ref={root} className="application-work stack" aria-label="Ansökans arbetsläge">
      <div className="application-work-focus stack">
        {waiting ? (
          <>
            <p>
              {task
                ? task.title
                : application.followUpDate
                  ? `Väntar på svar från ${application.organization}. Följ upp ${application.followUpDate}.`
                  : `Väntar på svar från ${application.organization}. Ingen påminnelse vald.`}
            </p>
            {task && (
              <p>
                {task.owner || "Jag"} · {task.date || "Utan datum"}
              </p>
            )}
            {(task ||
              (application.followUpDate &&
                application.followUpDate <= today())) && (
              <button className="button primary" onClick={onNextStep}>
                {task ? "Öppna nästa steg" : "Öppna uppföljningen"}
              </button>
            )}
            <button className="button secondary" onClick={onFollowUp}>
              Ändra uppföljning
            </button>
          </>
        ) : (
          <>
            {opened && <p>Har du skickat ansökan till arbetsgivaren?</p>}
            <div className="career-actions">
              {opened && <button className="button primary" onClick={onSent}>Markera skickad</button>}
              {canWrite ? (
                <a className={writeFirst ? "button primary" : "text-button"}
                  href={direct || home || CV_AGENT_URL} target="_blank" rel="noopener noreferrer"
                  onClick={(event) => {
                    external.current = event.currentTarget;
                    if (!direct) void copy();
                  }}>
                  {direct ? "Skriv med agenten ↗" : "Kopiera underlag och öppna ChatGPT ↗"}
                </a>
              ) : (
                <button className="button primary" onClick={onMaterials}>Lägg till annons</button>
              )}
              {applicationUrl && (
                <a className={stage === "apply" ? "button primary" : "button secondary"}
                  href={applicationUrl} target="_blank" rel="noopener noreferrer"
                  onClick={(event) => {
                    external.current = event.currentTarget;
                    if (opened) return;
                    const issue = onUpdate("application-opened");
                    if (issue) {
                      event.preventDefault();
                      setError(issue);
                    }
                  }}>
                  {opened ? "Tillbaka till arbetsgivaren ↗" : "Öppna ansökningssidan ↗"}
                </a>
              )}
              {!opened && <button className="text-button" onClick={onSent}>Markera skickad</button>}
            </div>
            {writeFirst && direct && <p className="help">Annonslänken följer med. Tryck på Skicka i ChatGPT för att börja.</p>}
            {!applicationUrl && application.advertisement?.text.trim() && (
              <button className="text-button" onClick={onMaterials}>Lägg till ansökningslänk</button>
            )}
          </>
        )}
        {message && <p role="status">{message}</p>}
        {error && <p role="alert">{error}</p>}
      </div>
      {!waiting && <FinalCvReview key={application.id} advertisement={application.advertisement?.text ?? ""} />}
      <details>
        <summary>Annons och dokument</summary>
        <div className="stack">
          <button className="text-button" onClick={onMaterials}>Redigera annons och dokument</button>
        {applicationAdvertisementUrls(application).map((url, i) => (
          <a key={url} href={url} target="_blank" rel="noopener noreferrer">
            {i === 0 ? "Öppna annons" : `Ytterligare annonskälla ${i + 1}`}
          </a>
        ))}
        {application.advertisement?.text && (
          <details>
            <summary>Läs annonsen</summary>
            <p className="career-notes">{application.advertisement.text}</p>
          </details>
        )}
        {application.materials?.map((material) => (
          <a
            key={material.id}
            href={documentUrl(material.url)}
            target="_blank"
            rel="noopener noreferrer"
          >
            {material.title} · {material.version || "Ingen version"}
          </a>
        ))}
          {!waiting && (
            <>
            <details>
              <summary>Visa CV-underlag</summary>
              <label>
                Underlag till CV-agenten
                <textarea
                  rows={7}
                  readOnly
                  value={prompt}
                  onFocus={(event) => event.target.select()}
                />
              </label>
              <button className="text-button" onClick={() => void copy()}>
                Kopiera CV-underlag
              </button>
            </details>
              {stage === "cv" && <details>
                <summary>Spara färdigt CV</summary>
            <label>
              CV-länk
              <input
                type="url"
                maxLength={2048}
                value={cvUrl}
                onChange={(event) => setCvUrl(event.target.value)}
                placeholder="Länk till ditt färdiga CV"
              />
            </label>
            <button
              className="button secondary" disabled={!cvUrl.trim()}
              onClick={() => setError(onUpdate("cv-ready", cvUrl.trim()) ?? "")}
            >
              Spara CV
            </button>
              </details>}
            </>
          )}
        {home && <a className="text-button" href="./cv-koppling.html" target="_blank" rel="noopener noreferrer">Hantera CV-koppling</a>}
        </div>
      </details>
    </section>
  );
}

