"use client";
import { useEffect, useRef, useState } from "react";
import { atsKeywordReview, atsPdfSignals } from "@/lib/ats-review";
import { readCvFile, type CvImportedDocument } from "@/lib/cv-file-import";
import { advertisementRequirements } from "@/lib/job-review";
import { AtsKeywords } from "./ats-keywords";

/** Inspect the exported version, not the general CV bank. Never upload or persist the file. */
export function FinalCvReview({ advertisement }: { advertisement: string }) {
  const request = useRef(0);
  useEffect(() => () => { request.current++; }, []);
  const [document, setDocument] = useState<CvImportedDocument | null>(null);
  const [error, setError] = useState("");
  const [reading, setReading] = useState(false);
  async function inspect(file: File) {
    const id = ++request.current;
    setDocument(null);
    setError("");
    setReading(true);
    try {
      if (!/\.pdf$/iu.test(file.name)) throw new Error("Välj den exporterade CV-filen i PDF-format.");
      const result = await readCvFile(file);
      if (result.format !== "pdf") throw new Error("Filen är inte en PDF.");
      if (id === request.current) setDocument(result);
    } catch (issue) {
      if (id === request.current)
        setError(issue instanceof Error ? issue.message : "PDF-filen kunde inte läsas.");
    } finally {
      if (id === request.current) setReading(false);
    }
  }
  const signals = document ? atsPdfSignals(document.text, document.emptyPages) : null;
  return (
    <details className="job-cv-comparison">
      <summary>Kontrollera färdigt CV (PDF){document ? " · textutvinning klar" : ""}</summary>
      <div className="stack">
        <p>Välj den PDF du tänker skicka, till exempel exporten från Canva. Filen granskas på din enhet och sparas inte.</p>
        <label>
          Exporterad CV-fil
          <input type="file" accept=".pdf,application/pdf" onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void inspect(file);
          }} />
        </label>
        {reading && <p role="status">Läser PDF-filen…</p>}
        {error && <p role="alert">{error}</p>}
        {document && signals && <>
          <p role="status"><strong>{document.name}</strong> · {document.pages} av {document.pages + document.emptyPages} sidor med läsbar text.</p>
          <ul>
            <li>{signals.readable ? "Läsbar text hittad." : "Mycket lite text hittades."}</li>
            <li>{signals.emptyPages ? signals.emptyPages + " sida/sidor saknar läsbar text." : "Ingen sida saknar all text."}</li>
            <li>{signals.contact ? "Kontaktliknande uppgifter hittades." : "Kontrollera kontaktuppgifter."}</li>
            <li>{signals.years ? "Årtal hittades." : "Kontrollera anställningsdatum."}</li>
            <li>{signals.headings ? "Minst en vanlig CV-rubrik hittades." : "Kontrollera CV-rubriker."}</li>
          </ul>
          <details>
            <summary>Kontrollera läsordningen</summary>
            <p className="help">Texten nedan visas i PDF-läsarens extraherade ordning. Kontrollera att rubriker, roller, datum och stycken inte blandas ihop. Detta kan inte certifieras automatiskt.</p>
            <textarea rows={12} readOnly aria-label="Extraherad PDF-text" value={document.text} />
          </details>
          <h4>Nyckelord i den färdiga PDF-filen</h4>
          <AtsKeywords result={atsKeywordReview(advertisementRequirements(advertisement), document.text)} />
          <button type="button" className="text-button" onClick={() => { request.current++; setDocument(null); setError(""); setReading(false); }}>Rensa PDF-kontroll</button>
        </>}
        {!advertisement.trim() && <p className="help">Annonstext saknas – endast PDF-tekniken kan kontrolleras.</p>}
      </div>
    </details>
  );
}
