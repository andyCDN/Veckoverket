"use client";
import { useState } from "react";
import type { JobApplication } from "@/lib/types";
import { today } from "@/lib/date";
import { suggestedFollowUpDate } from "@/lib/application-flow";
import { Modal } from "./modal";
export function ApplicationSent({
  application,
  onSave,
  onClose,
  mode = "send",
}: {
  application: JobApplication;
  onSave: (date: string) => string | undefined;
  onClose: () => void;
  mode?: "send" | "follow-up";
}) {
  const [date, setDate] = useState(
      mode === "send" ? suggestedFollowUpDate(today(), application.deadline) : application.followUpDate,
    ),
    [error, setError] = useState("");
  return (
    <Modal
      title={mode === "send" ? "Markera ansökan skickad" : "Ändra uppföljning"}
      description={`${application.role} · ${application.organization}`}
      onClose={onClose}
    >
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          setError(onSave(date) ?? "");
        }}
      >
        {mode === "send" && <p>Bekräfta först när du har skickat ansökan till arbetsgivaren.</p>}
        {mode === "send" && application.nextAction && application.nextAction !== "Förbered ansökan" && (
          <p>
            Nuvarande nästa steg ”{application.nextAction}” ersätts med väntan
            på arbetsgivaren.
          </p>
        )}
        <label>
          Följ upp (valfritt)
          <input
            type="date"
            min={today()}
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </label>
        {date && (
          <button
            type="button"
            className="text-button"
            onClick={() => setDate("")}
          >
            Ingen påminnelse
          </button>
        )}
        {error && <p role="alert">{error}</p>}
        <button className="button primary">
          {mode === "send" ? "Bekräfta skickad" : "Spara bevakning"}
        </button>
      </form>
    </Modal>
  );
}
