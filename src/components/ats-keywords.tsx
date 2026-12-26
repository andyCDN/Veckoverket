import { priorityLabels, type atsKeywordReview } from "@/lib/ats-review";

export function AtsKeywords({ result }: { result: ReturnType<typeof atsKeywordReview> }) {
  if (!result.hits.length)
    return <p className="help">Inga tydliga nyckelord kunde tas ut ur kraven. Läs originalannonsen.</p>;
  const labels = {
    exact: "Ordet finns",
    related: "Närliggande uttryck",
    unseen: "Ej hittat i texten",
  };
  return (
    <div className="stack">
      <p><strong>{result.exact} av {result.hits.length} sökord återfinns ordagrant</strong>
        {" · "}{result.related} närliggande · {result.unseen} ej hittade</p>
      {result.weighted.percent !== null && <p className="help">Viktad ordtäckning: {result.weighted.percent} % (formella krav och centrala kompetenser väger tyngre).</p>}
      <p className="help">Ordträffar är inte bevis på att hela kravet uppfylls. Närliggande uttryck behöver bedömas i sitt sammanhang. Använd bara annonsens ord där de stämmer med din faktiska erfarenhet.</p>
      {result.related > 0 && <p><strong>Möjliga förtydliganden:</strong> {result.hits.filter((hit) => hit.status === "related").slice(0, 4).map((hit) => hit.term).join(", ")}.</p>}
      <details>
      <summary>Visa nyckelord och textutdrag</summary>
      {(Object.keys(priorityLabels) as (keyof typeof priorityLabels)[]).map((priority) => {
        const hits = result.hits.filter((hit) => hit.priority === priority);
        if (!hits.length) return null;
        return (
          <div key={priority}>
            <h4>{priorityLabels[priority]}</h4>
            <ul className="job-requirement-list">
              {[...hits].sort((a, b) => ["unseen", "related", "exact"].indexOf(a.status) - ["unseen", "related", "exact"].indexOf(b.status)).map((hit) => (
                <li key={hit.term} className="job-requirement">
                  <strong>{hit.term}</strong> · {labels[hit.status]}
                  {hit.alternative && <p>Relaterat uttryck i underlaget: {hit.alternative}</p>}
                  {hit.evidence && (
                    <details>
                      <summary>Visa textutdrag</summary>
                      <blockquote className="job-review-evidence">{hit.evidence}</blockquote>
                    </details>
                  )}
                </li>
              ))}
            </ul>
          </div>
        );
      })}
      </details>
      <p className="help">Det här är en lokal, regelbaserad kontroll av språk och text, inte en prognos för ett visst rekryteringssystems urval.{result.truncated && " Högst 30 utvalda nyckelord visas; listan är inte fullständig."}</p>
    </div>
  );
}
