"use client";
import { useCvProject } from "./use-cv-project";
import { useEffect, useRef, useState } from "react";
import type { JobApplication } from "@/lib/types";
import { CV_AGENT_URL, cvAgentPrompt } from "@/lib/cv-agent";
import { readJobAdvertisement } from "@/lib/job-ad-reader";
import { jobAdvertisementUrl } from "@/lib/job-ad-url";
import { Modal } from "./modal";

export function CvAgent({
  application,
  onClose,
}: {
  application: JobApplication;
  onClose: () => void;
}) {
  const [text, setText] = useState(application.advertisement?.text ?? "");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const request = useRef<AbortController | null>(null);
  const source = jobAdvertisementUrl(application.advertisement?.url ?? "");
  const { home, direct } = useCvProject(application.advertisement?.url);
  const prompt = cvAgentPrompt(application, text);
  useEffect(() => () => request.current?.abort(), []);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(prompt);
      setMessage(
        "Underlaget är kopierat. Klistra in det i ChatGPT för att starta ansökningsagenten.",
      );
    } catch {
      setMessage(
        "Kopieringen blockerades. Markera och kopiera underlaget nedan manuellt och klistra in det i ChatGPT.",
      );
    }
  };
  return (
    <Modal
      title="Skapa CV för jobbet"
      description={`${application.role} · ${application.organization}`}
      onClose={onClose}
    >
      <div className="stack">
        <p>
          {direct ? "Direktöverföringen använder annonslänken. För egna textändringar, kopiera underlaget manuellt." : "Granska annonsen, öppna sedan ChatGPT och klistra in underlaget."}
          Ansökningsagenten anpassar CV, eventuellt brev och urvalsfrågor.
        </p>
        <p className="help">
          Dina privata grunddokument stannar i ChatGPT. Veckoverket kan inte
          skicka meddelanden eller hämta färdiga handlingar automatiskt.
        </p>
        <label>
          Annonstext för CV
          <textarea
            rows={7}
            maxLength={60000}
            value={text}
            onChange={(event) => {
              request.current?.abort();
              setLoading(false);
              setText(event.target.value);
              setMessage("");
            }}
          />
        </label>
        {!text.trim() && !direct && (
          <p>
            Annonsen saknar sparad text. Klistra in den här
            {source ? " eller läs den från annonslänken" : ""} innan du
            fortsätter.
          </p>
        )}
        {source && (
          <button
            type="button"
            className="button secondary"
            disabled={loading}
            onClick={async () => {
              if (
                text.trim() &&
                !window.confirm(
                  "Ersätta annonstexten här med text från länken?",
                )
              )
                return;
              request.current?.abort();
              const controller = new AbortController();
              request.current = controller;
              setLoading(true);
              setMessage("");
              try {
                const details = await readJobAdvertisement(
                  source,
                  controller.signal,
                  application,
                );
                if (controller.signal.aborted) return;
                if (!details.description?.trim())
                  throw new Error(
                    "Ingen annonstext kunde läsas. Klistra in annonsen manuellt.",
                  );
                setText(details.description.slice(0, 60000));
                setMessage(
                  "Annonsen är läst. Kontrollera att den gäller rätt tjänst innan du fortsätter.",
                );
              } catch (error) {
                if (!controller.signal.aborted)
                  setMessage(
                    error instanceof Error
                      ? error.message
                      : "Annonsen kunde inte läsas. Klistra in den manuellt.",
                  );
              } finally {
                if (!controller.signal.aborted) setLoading(false);
              }
            }}
          >
            {loading ? "Läser annonsen…" : "Läs annons från länken"}
          </button>
        )}
        {!prompt && direct && <a className="button primary" href={direct} target="_blank" rel="noopener noreferrer">Öppna med annonslänken ↗</a>}
        {prompt && (
          <>
            <label>
              Underlag till CV-agenten
              <textarea
                rows={9}
                readOnly
                value={prompt}
                onFocus={(event) => event.target.select()}
              />
            </label>
            <div className="career-actions">
              <button
                type="button"
                className="button secondary"
                onClick={() => void copy()}
              >
                Kopiera CV-underlag
              </button>
              <a
                className="button primary"
                href={direct || home || CV_AGENT_URL}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => { if (!direct) void copy(); }}
              >
                {direct ? "Öppna ansökningsagenten ↗" : "Kopiera och öppna ansökningsagenten ↗"}
              </a>
            </div>
            <p className="help">
              När handlingarna är godkända: spara länkarna under Dokumentunderlag
              på ansökan. Annonsändringar här används bara för detta underlag.
            </p>
          </>
        )}
        {message && <p role="status">{message}</p>}
      </div>
    </Modal>
  );
}
