"use client";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { atsCoverageComparison, atsKeywordReview, atsPdfSignals, atsReviewComplete, prioritizeRequirements, requirementPriority, priorityLabels } from "@/lib/ats-review";
import { compareApprovedPdfText, pdfTextDiagnostics } from "@/lib/ats-pdf-review";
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
        {result.weighted.percent !== null && ` · Viktad ordtäckning ${result.weighted.percent} %`}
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
  const [approvedText, setApprovedText] = useState("");
  const document = finalPdf.document;
  const baseline = baselineSource === "profile" ? profile?.text ?? null : baselinePdf.document?.text ?? null;
  const requirements = useMemo(() => advertisementRequirements(advertisement), [advertisement]);
  const comparison = useMemo(
    () => atsCoverageComparison(requirements, baseline, document?.text ?? null),
    [requirements, baseline, document],
  );
  const signals = document ? atsPdfSignals(document.text, document.emptyPages) : null;
  const diagnostics = useMemo(() => document ? pdfTextDiagnostics(document.text) : null, [document]);
  const approvedComparison = useMemo(() => document ? compareApprovedPdfText(approvedText, document.text) : null, [document, approvedText]);
  const topReview = useMemo(() => {
    const topText = document?.pdfInspection?.topText;
    if (topText == null) return null;
    const top = atsKeywordReview(requirements, topText).hits.filter((hit) => hit.priority === "formal" || hit.priority === "core");
    const visible = new Set(top.filter((hit) => hit.status === "exact").map((hit) => hit.term));
    const elsewhere = comparison.after?.hits.filter((hit) => (hit.priority === "formal" || hit.priority === "core") && hit.status === "exact" && !visible.has(hit.term)) ?? [];
    return { topText, visible: visible.size, total: top.length, elsewhere };
  }, [document, requirements, comparison.after]);
  const required = useMemo(() => compareJobRequirements(prioritizeRequirements(requirements), jobKeys, profile, false)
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
  const possibleExportMismatch = approvedComparison !== null && !approvedComparison.sameOrder;
  const complete = !possibleExportMismatch && !baselineIncomplete && atsReviewComplete(signals, comparison, inspectedReadingOrder, inspectedMerits);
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
          <p className="help">Samma {comparison.total} utvalda nyckelord i båda versionerna. Bara ordagranna träffar räknas i procenten; närliggande uttryck redovisas separat. Den viktade ordtäckningen använder vikterna 5/3/2/1/0 för formella krav, centrala kompetenser, meriter, personliga egenskaper respektive allmänna formuleringar. Klassningen är regelbaserad. Detta är inte en ATS-poäng eller bedömning av behörighet.{comparison.truncated && " Listan är begränsad till 30 ord, med krav före meriterande."}</p>
          {!comparison.before && <p className="help">Lägg till ett utgångsunderlag för att mäta förändringen.</p>}
          {baselineIncomplete && <p role="alert">Minst en sida i ursprunglig PDF saknar text. Före-värdet gäller bara läsbara sidor; slutkontrollen är inte fullständig.</p>}
          {baselineSource === "profile" && <p className="help">Före-värdet gäller sparat CV-underlag, inte en verifierad ursprunglig PDF.</p>}
        </>}

        {document && signals && <>
          <h4>Första intrycket</h4>
          {topReview && topReview.total > 0 ? <>
            <p><strong>{topReview.visible} av {topReview.total}</strong> prioriterade annonsord syns i övre tredjedelen av första PDF-sidan.</p>
            {topReview.elsewhere.length > 0 && <p className="help">Finns längre ner: {topReview.elsewhere.slice(0, 5).map((hit) => hit.term).join(", ")}. Lyft relevanta, styrkta meriter om det förbättrar helheten.</p>}
            <details><summary>Visa text från övre tredjedelen</summary><p className="help">Ungefärligt utdrag utifrån PDF-textens positioner; inte en visuell förhandsgranskning.</p><textarea rows={5} readOnly aria-label="Text i övre tredjedelen" value={topReview.topText} /></details>
          </> : <p className="help">{topReview ? "Inga prioriterade annonsord att mäta." : "Positioner saknas; övre tredjedelen kan inte mätas."}</p>}
          <h4>PDF-teknik</h4>
          <p role="status"><strong>{document.name}</strong> · {document.pages} av {document.pages + document.emptyPages} sidor med läsbar text.</p>
          <ul>
            <li>{signals.readable ? "Läsbar text hittad." : "Mycket lite text hittades."}</li>
            <li>{signals.emptyPages ? signals.emptyPages + " sida/sidor saknar läsbar text." : "Ingen sida saknar all text."}</li>
            <li>{signals.contact ? "Kontaktliknande uppgifter hittades." : "Kontrollera kontaktuppgifter."}</li>
            <li>{signals.years ? "Årtal hittades." : "Kontrollera anställningsdatum."}</li>
            <li>{signals.headings ? "Minst en vanlig CV-rubrik hittades." : "Kontrollera CV-rubriker."}</li>
          </ul>
          {diagnostics && <p className="help">Textsignaler: {diagnostics.suspectCharacters} misstänkta tecken · {diagnostics.adjacentRepeatedLines} upprepade intilliggande rader · {diagnostics.isolatedLetterRuns} särade bokstavssekvenser · {diagnostics.splitHyphens} ord vid radbrytning · {diagnostics.splitYears} delade årtal. Signalerna kan även vara avsiktliga.</p>}
          {document.pdfInspection && <p className="help">Positioner: {document.pdfInspection.positionedRuns}/{document.pdfInspection.totalRuns} textsegment · {document.pdfInspection.outsidePageRuns} startpunkter utanför sidan · {document.pdfInspection.upwardJumps} större hopp uppåt i textordningen. Kontrollera avklippning och kolumner visuellt.</p>}
          <details>
            <summary>Kontrollera läsordningen</summary>
            <p className="help">Texten nedan visas i PDF-läsarens extraherade ordning. Kontrollera rubriker, roller, datum, stycken och kontaktuppgifter. Läsordning och layout kan inte certifieras automatiskt.</p>
            <textarea rows={12} readOnly aria-label="Extraherad PDF-text" value={document.text} />
            <label>
              Godkänd CV-text (valfritt, om du vill jämföra exakt utkast)
              <textarea rows={5} maxLength={60000} value={approvedText} onChange={(event) => { resetConfirmation(); setApprovedText(event.target.value); }} />
            </label>
            {approvedComparison ? <p role="status">{approvedComparison.sameOrder ? "Samma normaliserade ord i samma ordning som godkänd text." : `Avvikelse: ${approvedComparison.missing} ord saknas, ${approvedComparison.extra} extra ord, ordningen skiljer sig. Kontrollera exporten och jämför med rätt utkast.`}</p> : <p className="help">Jämförelse med godkänt utkast ej genomförd. Det sparade kompetensunderlaget ersätter inte utkastet.</p>}
            {approvedComparison && !approvedComparison.sameOrder && <p className="help">{approvedComparison.missingExamples.length > 0 && `Exempel på saknade ord: ${approvedComparison.missingExamples.join(", ")}. `}{approvedComparison.extraExamples.length > 0 && `Exempel på extra ord: ${approvedComparison.extraExamples.join(", ")}.`}</p>}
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
                    <p className="help">{priorityLabels[requirementPriority(item)]}</p>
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
          <button type="button" className="text-button" onClick={() => { resetConfirmation(); finalPdf.clear(); setApprovedText(""); }}>Rensa PDF-kontroll</button>
        </>}
        {!advertisement.trim() && <p className="help">Annonstext saknas – endast PDF-tekniken kan kontrolleras.</p>}
      </div>
    </details>
  );
}
