"use client";
import { useState } from "react";
import { today } from "@/lib/date";
import type { SpontaneousApplicationInput } from "@/lib/spontaneous-applications";
import { Modal } from "./modal";

export function SpontaneousApplicationForm({
  onSave,
  onClose,
}: {
  onSave: (value: SpontaneousApplicationInput) => string | undefined;
  onClose: () => void;
}) {
  const [value, setValue] = useState<SpontaneousApplicationInput>({
    organization: "",
    role: "",
    appliedOn: today(),
    location: "",
  });
  const [error, setError] = useState("");
  return (
    <Modal
      title="Registrera spontanansökan"
      onClose={onClose}
      description="För en ansökan du redan har skickat utan en utannonserad tjänst. Den kommer med under Sökta jobb i rätt rapportmånad."
    >
      <form
        className="stack"
        onSubmit={(event) => {
          event.preventDefault();
          setError(onSave(value) ?? "");
        }}
      >
        <label>
          Arbetsgivare
          <input
            required
            maxLength={200}
            value={value.organization}
            onChange={(event) =>
              setValue({ ...value, organization: event.target.value })
            }
          />
        </label>
        <label>
          Yrkesroll
          <input
            required
            maxLength={200}
            placeholder="Exempelvis verksamhetsutvecklare"
            value={value.role}
            onChange={(event) =>
              setValue({ ...value, role: event.target.value })
            }
          />
        </label>
        <label>
          Ansökan skickad
          <input
            type="date"
            required
            max={today()}
            value={value.appliedOn}
            onChange={(event) =>
              setValue({ ...value, appliedOn: event.target.value })
            }
          />
        </label>
        <label>
          Arbetsort (valfritt)
          <input
            maxLength={200}
            value={value.location}
            onChange={(event) =>
              setValue({ ...value, location: event.target.value })
            }
          />
        </label>
        {error && <p role="alert">{error}</p>}
        <div className="modal-actions">
          <button type="button" className="button secondary" onClick={onClose}>
            Avbryt
          </button>
          <button type="submit" className="button primary">
            Spara spontanansökan
          </button>
        </div>
      </form>
    </Modal>
  );
}
