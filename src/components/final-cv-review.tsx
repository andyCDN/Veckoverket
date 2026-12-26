"use client";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { atsCoverageComparison, atsPdfSignals, atsReviewComplete } from "@/lib/ats-review";
import { readCvFile, type CvImportedDocument } from "@/lib/cv-file-import";
import { compareJobRequirements, cvEvidenceSuggestions } from "@/lib/job-cv-match";
import { advertisementRequirements } from "@/lib/job-review";
import type { JobCvProfile } from "@/lib/types";
import { AtsKeywords } from "./ats-keywords";

function usePdfInput() {
  const request = useRef(0);
  const [document, setDocument] = useState<CvImportedDocument | null>(null);
  const [error, setError] = useState("");
  const [reading, setReading] = useState(false);
  useEffect(() => () => { request.current++; }, []);
  function clear() {
    request.current++;
    setDocument(null);
    setError("");
    setReading(false);
  }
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
  return { document, error, reading, inspect, clear };
}

type Coverage = NonNullable<ReturnType<typeof atsCoverageComparison>["before"]>;
function CoverageRow({ label, result }: { label: string; result: Coverage | null }) {
  return (
    <div>
      <p><strong>{label}</strong>{" · "}{result
        ? `${result.percent} % (${result.exact} av ${result.hits.length} ordagrant)`
        : "Ej mätt"}</p>
      {result && result.percent !== null && (
        <progress style={{ width: "100%", accentColor: "var(--blue)" }} aria-label={label + " – ordagrann sökordstäckning"} value={result.exact} max={result.hits.length} />
      )}
      {result && <p className="help">
        {result.parts.filter((part) => part.total > 0).map((part) =>
          `${part.kind === "required" ? "Krav" : "Meriterande"}: ${part.exact}/${part.total}`).join(" · ")}
        {" · "}{result.related} närliggande
      </p>}
    </div>
  );
}

/** Inspect the exported version on-device. Neither input file nor extracted text is persisted or uploaded. */
export function FinalCvReview({
  advertisement, profile, jobKeys, onReviewReady, startOpen = false,
}: {
  advertisement: string;
  profile?: JobCvProfile;
  jobKeys: string[];
  onReviewReady: (ready: boolean) => void;
  startOpen?: boolean;
}) {
  const details = useRef<HTMLDetailsElement>(null);
  useEffect(() => { if (startOpen && details.current) details.current.open = true; }, [startOpen]);
  const finalPdf = usePdfInput();
  const baselinePdf = usePdfInput();
  const baselineGroup = useId();
  const [baselineSource, setBaselineSource] = useState<"profile" | "pdf">(profile ? "profile" : "pdf");
  const [inspectedReadingOrder, setInspectedReadingOrder] = useState(false);
  const [inspectedMerits, setInspectedMerits] = useState(false);
  const document = finalPdf.document;
  const baseline = baselineSource === "profile" ? profile?.text ?? null : baselinePdf.document?.text ?? null;
  const requirements = useMemo(() => advertisementRequirements(advertisement), [advertisement]);
  const comparison = useMemo(
    () => atsCoverageComparison(requirements, baseline, document?.text ?? null),
    [requirements, baseline, document],
  );
  const signals = document ? atsPdfSignals(document.text, document.emptyPages) : null;
  const required = useMemo(() => compareJobRequirements(requirements, jobKeys, profile, false)
    .filter((item) => item.kind === "required")
    .map((item) => ({ ...item, finalSuggestions: document ? cvEvidenceSuggestions(item.text, document.text) : [] })),
    [requirements, jobKeys, profile, document],
  );
  function resetConfirmation() {
    setInspectedReadingOrder(false);
    setInspectedMerits(false);
    onReviewReady(false);
  }
  const baselineIncomplete = baselineSource === "pdf" && Boolean(baselinePdf.document?.emptyPages);
  const complete = !baselineIncomplete && atsReviewComplete(signals, comparison, inspectedReadingOrder, inspectedMerits);
  useEffect(() => { onReviewReady(complete); }, [complete, onReviewReady]);
  useEffect(() => () => onReviewReady(false), [onReviewReady]);
  const beforeLabel = baselineSource === "profile" ? "Före · sparat CV-underlag" : "Före · ursprunglig PDF";
  return (
    <details ref={details} className="job-cv-comparison" data-ats-final-review>
      <summary>ATS-slutkontroll · {complete ? "Granskad" : finalPdf.reading ? "Läser PDF" : document ? "Granska resultat" : "Väntar på PDF"}</summary>
      <div className="stack">
        <p>Kontrollera den PDF du tänker skicka mot samma annons. Filerna läses på din enhet och sparas inte; kontrollen gäller bara den valda filen här.</p>
        <label>
          Exporterad CV-fil
          <input type="file" accept=".pdf,application/pdf" onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) { resetConfirmation(); void finalPdf.inspect(file); }
          }} />
        </label>
        {finalPdf.reading && <p role="status">Läser PDF-filen…</p>}
        {finalPdf.error && <p role="alert">{finalPdf.error}</p>}
        <details open={!profile || undefined}>
          <summary>Utgångsunderlag för jämförelsen</summary>
          {profile && <label style={{ flexDirection: "row", alignItems: "flex-start" }}>
            <input type="radio" name={baselineGroup} checked={baselineSource === "profile"} onChange={() => { resetConfirmation(); setBaselineSource("profile"); baselinePdf.clear(); }} />
            Sparat CV-underlag
          </label>}
          <label style={{ flexDirection: "row", alignItems: "flex-start" }}>
            <input type="radio" name={baselineGroup} checked={baselineSource === "pdf"} onChange={() => { resetConfirmation(); setBaselineSource("pdf"); }} />
            Ursprungligt CV (PDF)
          </label>
          {baselineSource === "pdf" && <label>
            Ursprunglig CV-fil före anpassning
            <input type="file" accept=".pdf,application/pdf" onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) { resetConfirmation(); void baselinePdf.inspect(file); }
            }} />
          </label>}
          {baselinePdf.reading && <p role="status">Läser ursprunglig PDF…</p>}
          {baselinePdf.error && <p role="alert">{baselinePdf.error}</p>}
          {baselineSource === "pdf" && baselinePdf.document && <p>{baselinePdf.document.name} · {baselinePdf.document.pages} läsbara sidor
            {baselinePdf.document.emptyPages ? ` · ${baselinePdf.document.emptyPages} utan text; jämförelsen är ofullständig` : ""}</p>}
          {baselineSource === "profile" && <p className="help">Det sparade underlaget kan vara bredare än originalmallen. Välj ursprunglig PDF för en verklig före/efter-jämförelse av CV-filer.</p>}
        </details>

        <h4>Nyckelordstäckning före och efter</h4>
        {!comparison.total ? <p className="help">Inga tydliga krav kunde extraheras ur annonsen. Nyckelordstäckning kan inte beräknas.</p> : <>
          <CoverageRow label={beforeLabel} result={comparison.before} />
          <CoverageRow label="Efter · exporterad PDF" result={comparison.after} />
          {comparison.before && comparison.after && <p>
            <strong>Förändring:</strong>{" "}
            {comparison.gained.length} nya ordagranna träffar · {comparison.lost.length} tidigare träffar saknas ordagrant.
            {" "}Netto {comparison.after.exact - comparison.before.exact > 0 ? "+" : ""}{comparison.after.exact - comparison.before.exact} ord.
          </p>}
          {comparison.lost.length > 0 && <p><strong>Kontrollera bortfall:</strong> {comparison.lost.map((hit) => hit.term).join(", ")}.</p>}
          {comparison.newWithoutTextSupport.length > 0 && <p><strong>Granska nya ord utan textträff i utgångsunderlaget:</strong> {comparison.newWithoutTextSupport.map((hit) => hit.term).join(", ")}. De kan vara riktiga meriter, men måste styrkas separat.</p>}
          <p className="help">Samma {comparison.total} utvalda nyckelord i båda versionerna. Bara ordagranna träffar räknas i procenten; närliggande uttryck redovisas separat. Detta är inte en ATS-poäng eller bedömning av behörighet.{comparison.truncated && " Listan är begränsad till 30 ord, med krav före meriterande."}</p>
          {!comparison.before && <p className="help">Lägg till ett utgångsunderlag för att mäta förändringen.</p>}
          {baselineIncomplete && <p role="alert">Minst en sida i ursprunglig PDF saknar text. Före-värdet gäller bara läsbara sidor; slutkontrollen är inte fullständig.</p>}
          {baselineSource === "profile" && <p className="help">Före-värdet gäller sparat CV-underlag, inte en verifierad ursprunglig PDF.</p>}
        </>}

        {document && signals && <>
          <h4>PDF-teknik</h4>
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
            <p className="help">Texten nedan visas i PDF-läsarens extraherade ordning. Kontrollera rubriker, roller, datum, stycken och kontaktuppgifter. Läsordning och layout kan inte certifieras automatiskt.</p>
            <textarea rows={12} readOnly aria-label="Extraherad PDF-text" value={document.text} />
          </details>
          <label style={{ flexDirection: "row", alignItems: "flex-start" }}>
            <input type="checkbox" checked={inspectedReadingOrder} onChange={(event) => setInspectedReadingOrder(event.target.checked)} />
            Jag har kontrollerat läsordning och att uppgifterna kommit med.
          </label>
          {required.length > 0 && <>
            <h4>Ska-krav och meritbelägg</h4>
            <p>{required.filter((item) => item.verdict === "supported").length} av {required.length} identifierade krav har tidigare bekräftat stöd i CV-underlaget. {required.filter((item) => !item.finalSuggestions.length).length} saknar föreslaget textstöd i den färdiga PDF-filen.</p>
            <details>
              <summary>Granska hela krav och möjliga belägg</summary>
              <ul className="job-requirement-list">
                {required.map((item) => (
                  <li key={item.text} className="job-requirement">
                    <strong>{item.text}</strong>
                    <p>{item.verdict === "supported" ? "Stöd tidigare bekräftat av dig" : item.verdict === "missing" ? "Stöd saknas enligt tidigare bedömning" : "Ej bekräftat"}</p>
                    {item.finalSuggestions.length ? <blockquote className="job-review-evidence">{item.finalSuggestions[0]}</blockquote> : <p>Inget tydligt textutdrag i PDF-filen.</p>}
                  </li>
                ))}
              </ul>
              <p className="help">Kontrollera hela kravet, inte bara orden. Textförslag är inte bevis på att en kvalifikation är uppfylld. Kravlistan är ett automatiskt urval ur annonsen.</p>
            </details>
          </>}
          {comparison.after && <>
            <h4>Nyckelord i den färdiga PDF-filen</h4>
            <AtsKeywords result={comparison.after} />
          </>}
          <label style={{ flexDirection: "row", alignItems: "flex-start" }}>
            <input type="checkbox" checked={inspectedMerits} onChange={(event) => setInspectedMerits(event.target.checked)} />
            Jag har granskat ska-krav, nya formuleringar och eventuella luckor mot faktiska meriter. Inga obestyrkta kvalifikationer har lagts till.
          </label>
          <p role="status">{complete ? "Slutkontrollen är genomförd för denna PDF. Det betyder inte att alla krav uppfylls." : "Slutkontrollen är inte fullständig. Komplettera underlaget eller hantera kvarstående kontrollpunkter."}</p>
          <button type="button" className="text-button" onClick={() => { resetConfirmation(); finalPdf.clear(); }}>Rensa PDF-kontroll</button>
        </>}
        {!advertisement.trim() && <p className="help">Annonstext saknas – endast PDF-tekniken kan kontrolleras.</p>}
      </div>
    </details>
  );
}
