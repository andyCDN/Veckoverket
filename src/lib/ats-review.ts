import type { AdRequirement } from "./job-review";

export const priorityLabels = {
  formal: "Formellt krav",
  core: "Central kompetens",
  preferred: "Meriterande",
  personal: "Personlig egenskap",
  generic: "Allmän formulering",
} as const;
export type RequirementPriority = keyof typeof priorityLabels;
const weights: Record<RequirementPriority, number> = { formal: 5, core: 3, preferred: 2, personal: 1, generic: 0 };
const formal = /(?:examen|examensbevis|(?:avslutad|avlagd|akademisk|eftergymnasial)\s+(?:högskole)?utbildning|högskoleutbildning|universitetsutbildning|legitimation|behörighet|körkort|medborgarskap|certifiering|säkerhetsklass|security clearance|degree|licen[cs]e|(?:minst|minimum|at least)\s+(?:\d+|ett|en|två|tre|fyra|fem|sex|sju|åtta|nio|tio|one|two|three|four|five)\s*(?:års?|years?))/iu;
const trait = /(?:självgående|noggrann|flexibel|prestigelös|initiativrik|social|nyfiken|strukturerad|kommunikativ|engagerad|lösningsorienterad|samarbetsförmåga)/iu;
const skillContext = /(?:erfarenhet|utbildning|kunskap|kompetens|ansvar|ledning|analys|metod|system|utveckling|förvaltning|språk|förhandling)/iu;
const filler = /(?:brinn(?:er|ande) för|gillar utmaningar|vill göra skillnad|högt i tak|många bollar i luften|positiv inställning)/iu;

export function requirementPriority(requirement: AdRequirement): RequirementPriority {
  if (requirement.kind === "required" && formal.test(requirement.text)) return "formal";
  if (!skillContext.test(requirement.text)) {
    if (filler.test(requirement.text)) return "generic";
    if (trait.test(requirement.text)) return "personal";
  }
  return requirement.kind === "required" ? "core" : "preferred";
}

export function prioritizeRequirements<T extends AdRequirement>(requirements: T[]): T[] {
  return [...requirements].sort((a, b) => weights[requirementPriority(b)] - weights[requirementPriority(a)]);
}

export type KeywordHit = {
  term: string;
  kind: AdRequirement["kind"];
  priority: RequirementPriority;
  weight: number;
  status: "exact" | "related" | "unseen";
  evidence?: string;
  alternative?: string;
};

// Related expressions are prompts to review evidence, never equivalent qualifications.
const concepts = [
  ["kvalificerat beslutsstöd", "beslutsstöd", "beslutsunderlag", "ärendeberedning", "politisk beredning", "beredningsarbete"],
  ["policyanalys", "policyarbete", "policyutveckling", "politiskt analysarbete", "remissarbete"],
  ["intressenthantering", "stakeholder management", "intressentdialog", "intressentsamverkan"],
  ["public affairs", "påverkansarbete", "intressepolitik", "samhällspåverkan", "intressebevakning"],
  ["strategisk kommunikation", "kommunikationsstrategi", "kommunikationsarbete", "opinionsbildning"],
  ["verksamhetsutveckling", "förbättringsarbete", "utvecklingsarbete", "processutveckling", "förändringsarbete"],
  ["samverkan", "samordning", "tvärfunktionell samverkan", "samordnat", "samverkat"],
  ["projektledning", "projektledare", "projektarbete", "projektlett"],
  ["omvärldsanalys", "omvärldsbevakning", "omvärldsarbete"],
  ["regelverksanalys", "regelverk", "regelfrågor", "regelutveckling"],
  ["ekonomisk styrning", "budgetarbete", "budgetberedning", "budgetförhandlingar"],
  ["offentlig förvaltning", "offentlig sektor", "kommunal förvaltning", "statlig förvaltning"],
  ["portföljstyrning", "portföljsamordning", "portföljförvaltning"],
  ["utredningsarbete", "utredningar", "utredning", "analysarbete"],
  ["civilsamhälle", "civilsamhället", "ideell sektor", "ideell organisation", "idéburen sektor"],
  ["digitalisering", "digital utveckling", "digitaliseringsarbete", "digitaliseringsstrategi"],
];

const stop = new Set(
  "att och eller inom samt som med har ska skall du vi dig ditt dina din för från till ett en den det de av är vara var varit mycket god goda hög relevant relevanta motsvarande erfarenhet erfarenheter erfaren utbildning utbildningar kunskap kunskaper arbete arbetet arbeta arbetat söker god förmåga flera flerårig års minst gärna meriterande krävs krav exempelvis också behöver dokumenterad gedigen bakgrund aktuell tidigare ansvar åren både kompetens kompetenser tjänsten rollen uppdraget ansökan meriterande önskvärt eller likvärdig särskilt språket känner kunna förmågan".split(" "),
);
const short = new Set(["eu", "it", "ai", "hr", "seo", "crm", "esg"]);
const normalized = (text: string) =>
  text.normalize("NFKC").toLocaleLowerCase("sv-SE").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const contains = (text: string, phrase: string) =>
  (" " + text + " ").includes(" " + phrase + " ");
const negation = /\b(?:saknar|saknat|ingen|inget|inga|inte|ej|utan erfarenhet|no experience|not experienced)\b/iu;

function fragments(cv: string) {
  return cv
    .replace(/^\[(?:Källa:[^\n]*|(?:Bild|Sida) \d+)\]\s*$/gmu, "")
    .split(/\n+|(?<=[.!?;])\s+/u)
    .map((text) => text.trim())
    .filter((text) => text.length >= 4 && !negation.test(text))
    .map((text) => ({ text, normalized: normalized(text) }));
}

export function atsKeywordReview(requirements: AdRequirement[], cv: string) {
  const sources = fragments(cv);
  const candidates = new Map<string, { term: string; kind: AdRequirement["kind"]; alternatives: string[]; priority: RequirementPriority }>();
  const add = (term: string, kind: AdRequirement["kind"], priority: RequirementPriority, alternatives: string[] = []) => {
    if (!candidates.has(term)) candidates.set(term, { term, kind, priority, alternatives });
  };
  // Mandatory requirements take priority; prefer multiword concepts before individual tokens.
  const sorted = prioritizeRequirements(requirements);
  for (const requirement of sorted) {
    const text = normalized(requirement.text);
    const priority = requirementPriority(requirement);
    let remaining = text;
    for (const group of concepts) {
      const match = [...group].sort((a, b) => b.length - a.length).find((term) => contains(text, term));
      if (!match) continue;
      add(match, requirement.kind, priority, group.filter((term) => term !== match));
      for (const term of group) {
        remaining = (" " + remaining + " ").replaceAll(" " + term + " ", " ").trim();
      }
    }
    for (const word of remaining.split(" ")) {
      if ((word.length >= 5 || short.has(word)) && /^\p{L}+$/u.test(word) && !stop.has(word))
        add(word, requirement.kind, priority);
    }
  }
  const hits: KeywordHit[] = [...candidates.values()].slice(0, 30).map<KeywordHit>(({ term, kind, alternatives, priority }) => {
    const weight = weights[priority];
    const exact = sources.find((s) => contains(s.normalized, term));
    if (exact) return { term, kind, priority, weight, status: "exact", evidence: exact.text.slice(0, 600) };
    for (const alternative of alternatives) {
      const related = sources.find((s) => contains(s.normalized, alternative));
      if (related) return { term, kind, priority, weight, status: "related", alternative, evidence: related.text.slice(0, 600) };
    }
    return { term, kind, priority, weight, status: "unseen" };
  });
  const totalWeight = hits.reduce((sum, hit) => sum + hit.weight, 0);
  const exactWeight = hits.reduce((sum, hit) => sum + (hit.status === "exact" ? hit.weight : 0), 0);
  return {
    hits,
    weighted: { totalWeight, exactWeight, percent: totalWeight ? Math.round(100 * exactWeight / totalWeight) : null },
    exact: hits.filter((h) => h.status === "exact").length,
    related: hits.filter((h) => h.status === "related").length,
    unseen: hits.filter((h) => h.status === "unseen").length,
    truncated: candidates.size > hits.length,
  };
}

type KeywordReview = ReturnType<typeof atsKeywordReview>;

function coverage(review: KeywordReview) {
  const parts = (["required", "preferred"] as const).map((kind) => {
    const hits = review.hits.filter((hit) => hit.kind === kind);
    return {
      kind,
      total: hits.length,
      exact: hits.filter((hit) => hit.status === "exact").length,
      related: hits.filter((hit) => hit.status === "related").length,
    };
  });
  return {
    ...review,
    percent: review.hits.length ? Math.round((100 * review.exact) / review.hits.length) : null,
    parts,
  };
}

/** Use the same ad-derived keyword set in both versions; no comparison without text. */
export function atsCoverageComparison(requirements: AdRequirement[], baseline: string | null, final: string | null) {
  const candidates = atsKeywordReview(requirements, "");
  const before = baseline?.trim() && candidates.hits.length ? coverage(atsKeywordReview(requirements, baseline)) : null;
  const after = final?.trim() && candidates.hits.length ? coverage(atsKeywordReview(requirements, final)) : null;
  const gained: KeywordHit[] = [], lost: KeywordHit[] = [], newWithoutTextSupport: KeywordHit[] = [];
  if (before && after) {
    const prior = new Map(before.hits.map((hit) => [hit.term, hit]));
    for (const hit of after.hits) {
      const previous = prior.get(hit.term);
      if (!previous) continue;
      if (hit.status === "exact" && previous.status !== "exact") {
        gained.push(hit);
        if (previous.status === "unseen") newWithoutTextSupport.push(hit);
      }
      if (hit.status !== "exact" && previous.status === "exact") lost.push(hit);
    }
  }
  return { total: candidates.hits.length, truncated: candidates.truncated, before, after, gained, lost, newWithoutTextSupport };
}

export function atsPdfSignals(text: string, emptyPages: number) {
  const plain = text.replace(/^\[Sida \d+\]\s*$/gmu, "").trim();
  return {
    readable: /\p{L}{3}/u.test(plain),
    emptyPages,
    contact: /[\w.%+-]+@[\w.-]+\.[a-z]{2,}/iu.test(plain) || /(?:\+46|0)\s*\d(?:[\s-]*\d){7,11}/u.test(plain),
    years: /\b(?:19|20)\d{2}\b/u.test(plain),
    headings: /(?:^|\n)\s*(?:arbetslivserfarenhet|erfarenhet|yrkeserfarenhet|utbildning|kompetenser|experience|education|skills)\s*:?\s*(?:\n|$)/iu.test(plain),
  };
}

/** Completion records a reviewed file, not eligibility or ranking. */
export function atsReviewComplete(
  signals: ReturnType<typeof atsPdfSignals> | null,
  comparison: ReturnType<typeof atsCoverageComparison>,
  inspectedReadingOrder: boolean,
  inspectedMerits: boolean,
) {
  return Boolean(signals?.readable && signals.emptyPages === 0 && signals.contact && signals.years && signals.headings &&
    comparison.before && comparison.after && inspectedReadingOrder && inspectedMerits);
}
