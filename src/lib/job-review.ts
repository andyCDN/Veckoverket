import type { JobWatchJob } from "./job-watch-config";
import type { JobApplication, JobSearchData } from "./types";
import { compareJobRequirements } from "./job-cv-match";
import { watchJobUrls } from "./job-watch-feed";

export type AdRequirement = { text: string; kind: "required" | "preferred" };
export type JobReview = {
  kind: "priority" | "possible" | "outside" | "incomplete";
  reason: string;
  evidence: string;
  requirements: AdRequirement[];
  concerns: string[];
  score: number;
  preference?: string;
  interest?: string;
};

const tidy = (text: string) => text.replace(/\s+/gu, " ").trim();
const normalize = (text: string) =>
  tidy(text.normalize("NFKC")).toLocaleLowerCase("sv-SE");
const qualificationHeading =
  /(?:^|\n)\s*(?:kvalifikationer|din bakgrund|din profil|om dig|vem är du|kravprofil|dina kunskaper)(?=\s|:|$)/iu;
const candidateIntro = /vi söker dig som/iu;
const merit =
  /(?:meriterande|vi ser gärna|det är ett plus|en fördel om|önskvärt)/iu;
const explicitRequired =
  /(?:krävs|krav på|ska ha|måste ha|du behöver ha|obligatorisk|formella krav)/iu;
const requirementContent =
  /(?:utbildning|examen|erfarenhet|arbetat (?:med|som)|minst \d+ år|ledarskap|medborgarskap|behörighet|legitimation|flytande|goda kunskaper i (?:svenska|engelska))/iu;
const sectionEnd =
  /(?:^|\n)\s*(?:ansökan|övrigt|övrig information|anställningsvillkor|anställningsform|om arbetsplatsen|om oss|om naturvårdsverket|kontaktuppgifter|välkommen med din ansökan)\b/iu;

function sentences(text: string) {
  return text
    .replace(/\r\n?/gu, "\n")
    .replace(
      /t\.ex\.|bl\.a\.|m\.m\.|m\.fl\.|\bex\.|\bca\./giu,
      (abbreviation) => abbreviation.replaceAll(".", "\uE000"),
    )
    .split(/\n+|(?<=[.!?])\s+/u)
    .map((line) => tidy(line.replaceAll("\uE000", ".")))
    .filter(Boolean);
}

export function advertisementRequirements(text: string): AdRequirement[] {
  const start = qualificationHeading.exec(text) ?? candidateIntro.exec(text);
  const section = start ? text.slice(start.index) : text;
  const end = sectionEnd.exec(section.slice(1));
  const content = end ? section.slice(0, end.index + 1) : section;
  const chunks = sentences(content);
  let mode: "required" | "preferred" = "required";
  const result: AdRequirement[] = [],
    seen = new Set<string>();
  for (const raw of chunks) {
    const line = raw.replace(/^[•*\-–]\s*/u, "");
    if (
      /(?:behöver inte|måste inte|krävs inte|inget krav|inte (?:ett )?krav)/iu.test(
        line,
      )
    )
      continue;
    if (merit.test(line)) mode = "preferred";
    else if (
      explicitRequired.test(line) ||
      /^(?:krav|kvalifikationer|din bakgrund|din profil)\s*$/iu.test(line)
    )
      mode = "required";
    if (!requirementContent.test(line) || line.length < 15) continue;
    if (
      !/^(?:du |vi söker dig som |vi ser att du |för .{0,80}krävs|minst |flerårig|flera års|gedigen|dokumenterad|aktuell|relevant |avlagd |avslutad |en (?:avslutad|relevant|akademisk)|akademisk |universitets|högskole|eftergymnasial|masterexamen|kandidatexamen|magisterexamen|doktorsexamen|juristexamen|civilingenjörsexamen|utbildning|erfarenhet|kunskap|arbetat |har |mycket god|god förmåga|goda kunskaper|svenskt medborgarskap)/iu.test(
        line,
      ) &&
      !explicitRequired.test(line)
    )
      continue;
    // Outside a qualification section only explicit candidate requirements count.
    if (
      !start &&
      !explicitRequired.test(line) &&
      !/^(?:du har|vi söker dig som har|vi ser att du har)/iu.test(line)
    )
      continue;
    const key = normalize(line);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({ text: line, kind: merit.test(line) ? "preferred" : mode });
  }
  return result;
}

const families = [
  {
    role: /politi(?:sk|skt)|policy|public affairs|intressepolit|påverkans|sakkunnig/iu,
    work: /påverkansarbete|politiskt arbete|policy(?:arbete|utveckling|analys)|remiss(?:var|er)|politiska (?:beslut|processer)|opinionsbildning|EU:s? (?:institutioner|beslutsprocesser)/iu,
    reason: "Arbetsuppgifterna gäller politik, policy eller samhällspåverkan.",
    points: 40,
  },
  {
    role: /kommunikatör|kommunikations|presschef|pressansvar|public affairs/iu,
    work: /kommunikations(?:arbete|strategi|plan|insats|rådgivning)|press(?:arbete|frågor|meddelanden)|medie(?:relationer|kontakter)|varumärkes(?:arbete|utveckling)|opinionsbildning|budskap/iu,
    reason:
      "Rollen innehåller strategisk kommunikation, press eller opinionsarbete.",
    points: 38,
  },
  {
    role: /utredare|handläggare|samordnare|strateg|verksamhetsutvecklare/iu,
    work: /beslutsunderlag|utredningar|utredningsarbete|analys(?:arbete|er)|samordna|samordning|remiss(?:var|er)|politiska|civila samhället|verksamhetsutveckling/iu,
    reason:
      "Annonsen beskriver utredning, samordning eller verksamhetsutveckling.",
    points: 26,
  },
  {
    role: /projektledare|projektansvarig|verksamhetschef|enhetschef|avdelningschef|kanslichef|generalsekreterare|förbundschef|insamlingschef/iu,
    work: /leda|ledarskap|utveckla verksamheten|personalansvar|projektledning|projektledare|projektarbete|samordna/iu,
    reason:
      "Arbetsuppgifterna omfattar projektledning eller ledning av verksamhet.",
    points: 22,
  },
];

const otherRole =
  /(?:\b(?:siem|it|support|system|nätverks|applikations)[- ]?tekniker|forskningsingenjör|doktorand|postdoktor|\bforskare\b|systemutvecklare|programmerare|testledare|\bit[- ]strateg|\bit[- ]samordnare|informationssäkerhet|cybersäkerhet|dataskydd|\bnautisk|toxikolog|palynolog|ringmärkning|kapacitetsmodell|redovisning|internrevisor|inköpare|upphandling|hyresjuridisk|klienthandläggare|domstolshandläggare|rättssakkunnig|kvalificerad jurist|markåtkomst|laborativa miljöer|säkerhetstjänst|vid Must|operativ samordning|säkerhetsskydd|underrättelseproduktion|infrastruktursektionen|uttagsfrågor)/iu;
const clearProfessionTitle =
  /^(?:(?:senior|junior|erfaren|legitimerad|specialistutbildad|biträdande)\s+)*(?:sjuksköterska|undersköterska|läkare|tandläkare|psykolog|fysioterapeut|förskollärare|grundskollärare|gymnasielärare|lärare|socialsekreterare|doktorand|postdoktor|professor|forskare|forskningsingenjör|laboratorieingenjör|systemutvecklare|programmerare|(?:siem|it|support|system|nätverks|applikations)[- ]?tekniker)\b/iu;
const communicationOrPolicyRole =
  /kommunikatör|kommunikations(?:strateg|chef|ansvarig)|presschef|pressansvarig|policyexpert|politiskt sakkunnig|intressepolitisk/iu;
const specialistRequirements = [
  {
    pattern: /doktorsexamen|disputerad|forskarutbildning/iu,
    label: "Annonsen anger forskarutbildning eller doktorsexamen som krav.",
  },
  {
    pattern: /juristexamen|juridisk (?:examen|utbildning)/iu,
    label: "Annonsen anger en särskild juridisk utbildning som krav.",
  },
  {
    pattern:
      /(?:examen|utbildning).{0,130}(?:fysik|toxikologi|biologi|kemi|medicin|civilingenjör|högskoleingenjör|datavetenskap|systemvetenskap)|(?:civilingenjörs|veterinär|sjuksköterske|läkar)examen/iu,
    label:
      "Annonsen har ett uttryckligt utbildningskrav inom ett specialistområde.",
  },
  {
    pattern:
      /(?:erfarenhet|kunskap).{0,120}(?:windows|linux|nätverksarkitektur|python|powershell|elkraft|konstruktion|byggprojekt)/iu,
    label: "Annonsen anger tekniska specialistkunskaper som krav.",
  },
];
const broaderEducation =
  /statsvetenskap|samhällsvetenskap|kommunikation|nationalekonomi|företagsekonomi|exempelvis.{0,100}juridik/iu;
const watchArea =
  /stockholm|sundbyberg|solna|nacka|huddinge|haninge|tyresö|täby|danderyd|lidingö|sollentuna|järfälla|botkyrka|södertälje|salem|vaxholm|värmdö|vallentuna|upplands|sigtuna|nynäshamn|norrtälje|ekerö|österåker|bromma|farsta|kista|hägersten|älvsjö|skarpnäck|skärholmen|vällingby|hässelby|spånga|enskede|distans|remote|flexibelt|hela sverige|ej specificerad/iu;
const fullyRemote =
  /(?:tjänsten|rollen|arbetet|uppdraget).{0,60}(?:helt|100\s*%).{0,15}(?:på distans|remote)|(?:arbeta|jobba).{0,30}(?:helt på distans|var som helst i Sverige)/iu;
const partialRemote =
  /(?:delvis|hybrid)|(?:en|två|tre|fyra|[1-4]) dagar?.{0,20}(?:veck|månad)/iu;

function workText(text: string) {
  const first =
    /arbetsuppgifter|om (?:tjänsten|rollen|uppdraget)|ditt uppdrag|i rollen|i arbetet ingår/iu.exec(
      text,
    );
  const qualification = qualificationHeading.exec(text);
  const start =
    first && (!qualification || first.index < qualification.index)
      ? first.index
      : 0;
  const content = text.slice(start);
  const end = qualificationHeading.exec(content.slice(1));
  return end ? content.slice(0, end.index + 1) : content;
}

function evidenceFor(text: string, pattern: RegExp) {
  const chunks = sentences(text);
  const line = chunks.find((chunk) => {
    const match = pattern.exec(chunk);
    if (!match || chunk.length < 30) return false;
    const before = chunk.slice(0, match.index),
      after = chunk.slice(match.index + match[0].length);
    return (
      !/(?:inte|ingen|inga|inget|ej)\s+(?:[\p{L}-]+\s+){0,3}$/iu.test(before) &&
      !/^\s+(?:ingår|krävs)\s+inte/iu.test(after)
    );
  });
  if (!line) return "";
  if (line.length <= 360) return line;
  const match = pattern.exec(line)!;
  const start = Math.max(0, match.index - 90),
    end = Math.min(line.length, start + 330);
  return `${start ? "…" : ""}${line.slice(start, end)}${end < line.length ? "…" : ""}`;
}

/** Reviews the advertised role against the search direction. It does not certify a person's eligibility. */
export function reviewWatchJob(job: JobWatchJob): JobReview {
  const text = job.text?.trim() ?? "",
    requirements = advertisementRequirements(text);
  const base = {
    evidence: "",
    requirements,
    concerns: [] as string[],
    score: 0,
  };
  if (clearProfessionTitle.test(tidy(job.role)))
    return {
      ...base,
      kind: "outside",
      reason:
        "Titeln avser ett annat yrkesområde än din nuvarande sökinriktning.",
      evidence: tidy(job.role),
    };
  if (text.length < 180)
    return {
      ...base,
      kind: "incomplete",
      reason:
        "Hela annonstexten behövs för att granska arbetsuppgifter och krav.",
    };
  if (otherRole.test(job.role) && !communicationOrPolicyRole.test(job.role))
    return {
      ...base,
      kind: "outside",
      reason:
        "Rollen har en annan specialistinriktning än det nuvarande sökurvalet.",
    };
  const outsideArea = !!job.location && !watchArea.test(job.location);
  const remoteUnclear =
    outsideArea &&
    (!fullyRemote.test(tidy(text)) || partialRemote.test(tidy(text)));
  if (outsideArea && !/distans|remote/iu.test(text))
    return {
      ...base,
      kind: "outside",
      reason: `Placeringen är ${job.location}, utanför Stockholmsområdet, och annonsen anger inte arbete helt på distans.`,
    };
  const required = requirements.filter((item) => item.kind === "required");
  const specialist = required.find((item) =>
    specialistRequirements.some(
      (rule, index) =>
        rule.pattern.test(item.text) &&
        (index === 0 || !broaderEducation.test(item.text)),
    ),
  );
  const work = workText(text);
  const matched = families.filter(
    (family) => family.role.test(job.role) && !!evidenceFor(work, family.work),
  );
  if (!matched.length)
    return {
      ...base,
      kind: "possible",
      reason:
        "Arbetsuppgifterna ger ännu ingen tydlig träff mot sökinriktningen.",
    };
  const strongest = matched[0];
  const score =
    Math.max(...matched.map((family) => family.points)) +
    (matched.length > 1 ? 8 : 0);
  const evidence = evidenceFor(work, strongest.work);
  if (!job.location || !required.length || remoteUnclear)
    return {
      ...base,
      kind: "possible",
      evidence,
      score: score - 10,
      reason: remoteUnclear
        ? "Placeringen ligger utanför Stockholmsområdet och omfattningen av distansarbetet behöver kontrolleras."
        : !job.location
          ? "Arbetsuppgifterna är relevanta, men placeringen behöver kontrolleras."
          : "Arbetsuppgifterna är relevanta, men tydliga krav kunde inte urskiljas i underlaget.",
    };
  if (specialist) {
    const concern = specialistRequirements.find((rule) =>
      rule.pattern.test(specialist.text),
    )!.label;
    return {
      ...base,
      kind: "possible",
      reason:
        "Arbetsuppgifterna berör sökinriktningen, men ett specialistkrav behöver prövas först.",
      evidence,
      concerns: [concern],
      score: score - 15,
    };
  }
  return {
    ...base,
    kind: "priority",
    reason: strongest.reason,
    evidence,
    score,
  };
}

export function orderedJobReviews(
  jobs: JobWatchJob[],
  applications: Pick<JobApplication, "role" | "status">[] = [],
  personal?: JobSearchData,
) {
  const order = { priority: 0, possible: 1, incomplete: 2, outside: 3 };
  const tags = (role: string): string[] =>
    normalize(role).match(
      /politiskt sakkunnig|policyexpert|kommunikatör|kommunikationsstrateg|kommunikationschef|pressansvarig|presschef|handläggare|utredare|projektledare|samordnare|kanslichef|chefssekreterare|verksamhetsutvecklare|enhetschef|avdelningschef|verksamhetschef/gu,
    ) ?? [];
  const preferred = new Set(
    applications
      .filter((job) =>
        ["draft", "sent", "interview", "offer"].includes(job.status),
      )
      .flatMap((job) => tags(job.role)),
  );
  return jobs
    .map((job) => {
      let review = reviewWatchJob(job);
      const comparison = compareJobRequirements(
        review.requirements,
        watchJobUrls(job),
        personal?.cvProfile,
        false,
      );
      const required = comparison.filter((item) => item.kind === "required");
      const supported = required.filter(
        (item) => item.verdict === "supported",
      ).length;
      if (
        required.some((item) => item.verdict === "missing") &&
        review.kind !== "outside"
      ) {
        review = {
          ...review,
          kind: "outside",
          reason:
            "Du har markerat att ett angivet krav saknar stöd i CV:t. Pröva det innan du söker.",
          score: review.score - 20,
        };
      } else if (
        review.kind === "possible" &&
        review.concerns.length &&
        supported === required.length &&
        required.length > 0
      ) {
        review = {
          ...review,
          kind: "priority",
          reason:
            "Arbetsuppgifterna ligger inom sökinriktningen och du har bekräftat CV-stöd för de urskilda kraven.",
        };
      }
      if (review.kind === "priority")
        review = {
          ...review,
          score: review.score + Math.min(12, supported * 3),
        };
      const disliked = (personal?.decisions ?? []).some(
        (decision) =>
          decision.kind === "dismissed" &&
          decision.reason === "role" &&
          tags(job.role).some((tag) => tags(decision.role).includes(tag)),
      );
      if (disliked && review.kind === "priority")
        review = {
          ...review,
          score: review.score - 20,
          interest:
            "Lägre prioritet: liknar en roll du valt bort på grund av inriktningen.",
        };
      const similar =
        review.kind === "priority" &&
        tags(job.role).some((tag) => preferred.has(tag));
      return {
        job,
        review: similar
          ? {
              ...review,
              score: review.score + 20,
              preference: "Liknar en roll i dina aktiva ansökningar.",
            }
          : review,
      };
    })
    .sort(
      (a, b) =>
        order[a.review.kind] - order[b.review.kind] ||
        b.review.score - a.review.score ||
        (a.job.deadline || "9999").localeCompare(b.job.deadline || "9999") ||
        a.job.role.localeCompare(b.job.role, "sv"),
    );
}

function compact(lines: string[], limit: number) {
  const selected: string[] = [];
  for (const line of lines) {
    if (selected.includes(line)) continue;
    if (selected.length && selected.join(" · ").length + line.length + 3 > limit) break;
    selected.push(line);
    if (selected.length === 2) break;
  }
  const value = selected.join(" · ").replace(/\. · /gu, ". ");
  if (value.length <= limit) return value;
  return value.slice(0, limit - 1).replace(/\s+\S*$/u, "") + "…";
}

/** Short excerpts from the ad only. Keep the matching score independent. */
export function jobCardSummary(text: string, summary = "") {
  const source = (text.trim() || summary.trim())
    .replace(/[\t ]*[•▪●]\s*/gu, "\n")
    .replace(/(?:^|\s)(Arbetsuppgifter|Dina arbetsuppgifter|Kvalifikationer|Din kompetens|Kravprofil|Meriterande|Din bakgrund|Din profil|Om dig|Ditt uppdrag|Krav)\s*:[ \t]*/gu, "\n$1\n");
  const work: string[] = [], general: string[] = [], qualifications: string[] = [], extras: string[] = [];
  let section = "intro";
  for (const raw of sentences(source)) {
    const line = raw.replace(/^[-–*]\s*/u, "").trim();
    if (/^(?:(?:dina |huvudsakliga |exempel på )?arbetsuppgifter|ditt uppdrag|om (?:tjänsten|rollen|uppdraget)(?: som .{1,60})?|uppdraget|din roll|ansvarsområden|vad du kommer att göra)[:.]?$/iu.test(line)) {
      section = "work";
      continue;
    }
    if (/^(?:kvalifikationer|krav(?:profil)?|din (?:kompetens|profil|bakgrund)|om dig|vem är du\??|vi söker dig som|dina (?:erfarenheter|kvalifikationer)|utbildning och erfarenhet)[:.]?$/iu.test(line)) {
      section = "qualifications";
      continue;
    }
    if (sectionEnd.test(line) || /^(?:vi erbjuder|kontakt|så ansöker du|om företaget|anställningen|personliga egenskaper|meriterande|det är meriterande|vi ser gärna)/iu.test(line)) {
      section = merit.test(line) ? "merit" : "other";
      continue;
    }
    if (section === "merit" && !line.endsWith(":") && requirementContent.test(line)) extras.push(line);
    if (section === "merit" || line.length < 12 || /[:?]$/u.test(line) || merit.test(line)) continue;
    if (/^(?:du har |du behöver |vi söker dig som har |vi ser att du har )/iu.test(line) || explicitRequired.test(line) || section === "qualifications") {
      if (/(?:utbildning|examen|erfarenhet|kunskap|kompetens|förmåga|behörighet|legitimation|körkort|år[s ]|arbetat|svenska|engelska)/iu.test(line) &&
        !/(?:\binte\b|\binget\b|\bej\b|inget krav)/iu.test(line)) qualifications.push(line);
      continue;
    }
    if (section === "other" || /^(?:vi söker|vill du|vi är|välkommen|tjänsten är|anställningen|läs mer|ansök|du är )/iu.test(line)) continue;
    if (/(?:du kommer att|kommer du att|du (?:ansvarar|leder|driver|arbetar|samordnar|utvecklar|tar fram|analyserar|stöttar|skriver|planerar|utreder)|i (?:rollen|uppdraget|arbetet) ingår|dina arbetsuppgifter|ansvar för)/iu.test(line)) work.push(line);
    else if (section === "work") general.push(line);
  }
  const items = advertisementRequirements(source);
  const required = items.filter(item => item.kind === "required" && !extras.includes(item.text) && !/\b(?:inte|ej|inget)\b/iu.test(item.text)).map(item => item.text);
  const preferred = items.filter(item => item.kind === "preferred").map(item => item.text);
  const fallback = summary.trim().length <= 180 && !/(?:krav|erfarenhet|meriterande|utbildning|vi söker|vill du|\?)/iu.test(summary) ? tidy(summary) : "";
  return {
    duties: compact([...work, ...general], 240) || fallback,
    qualifications: compact([...required, ...qualifications], 210),
    merit: compact([...preferred, ...extras].slice(0, 1), 120),
  };
}
