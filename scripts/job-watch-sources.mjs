import { load } from "cheerio";
import { JOB_WATCH_SOURCES } from "../src/lib/job-watch-config.ts";

export { JOB_WATCH_SOURCES };
const normalize = (value) => value.normalize("NFKC").toLocaleLowerCase("sv-SE");
const rolePattern =
  /analytiker|policy|utred|handlägg|sakkunn|strateg|projektled|projektchef|projektansvar|projektkoord|samordn|verksamhetsutveckl|organisationsutveckl|utvecklingsled|kommunikat|kommunikation|pressansvar|presschef|public affairs|opinions|påverkan|intressepolit|policy|politiskt|kansli(?:chef|samordn|handlägg|sekreter)|generalsekreter|förbundssekreter|förbundschef|verksamhetschef|enhetschef|avdelningschef|förvaltningschef|insaml|fundrais|chefssekreter/iu;
const specialistPattern =
  /sjuksköter|undersköter|socialsekreter|socionom|biståndshandlägg|hemtjänst|vård|omsorgsboende|gruppbostad|servicehus|\blss\b|förskol|\brektor\b/iu;
const locationPattern =
  /stockholm|sundbyberg|solna|nacka|huddinge|haninge|tyresö|täby|danderyd|lidingö|sollentuna|järfälla|botkyrka|södertälje|salem|vaxholm|värmdö|vallentuna|upplands|sigtuna|nynäshamn|norrtälje|ekerö|österåker|bromma|farsta|kista|hägersten|älvsjö|skarpnäck|skärholmen|vällingby|hässelby|spånga|enskede|distans|remote|flexibelt|hela sverige|ej specificerad/iu;

const adPaths = {
  "platsbanken": /^\/platsbanken\/annonser\/[1-9]\d{0,23}\/?$/u,
  "ideella-jobb": /^\/jobs\/[^/]+\/?$/u,
  "stockholms-stad": /^\/lediga-jobb\/platsannonser\/[^/]+\/?$/u,
  "jobba-statligt": /^\/jobb\/\d{4}\/[a-z]+\/\d{2,4}\/[^/]+\/?$/iu,
};

export function matchesWatchProfile(job) {
  return (
    rolePattern.test(job.role) &&
    !specialistPattern.test(job.role) &&
    (job.sourceId === "stockholms-stad" || locationPattern.test(job.location))
  );
}

export function sourceUrl(raw, source, advertisement = false) {
  if (typeof raw !== "string" || !raw.trim()) return;
  try {
    const url = new URL(raw, source.url);
    const base = new URL(source.url);
    if (
      url.protocol !== "https:" ||
      url.hostname !== base.hostname ||
      url.port ||
      url.username ||
      url.password
    )
      return;
    if (advertisement && !adPaths[source.id]?.test(url.pathname)) return;
    url.hash = "";
    return url.href;
  } catch {
    /* Invalid source links are never followed. */
  }
}

function safeApplicationUrl(value, base) {
  try {
    const url = new URL(value, base);
    if (
      value &&
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !url.port &&
      url.href.length <= 2048
    )
      return url.href;
  } catch {
    /* Keep the advertisement link when no safe application URL exists. */
  }
}

export function htmlText(html, limit = 60000) {
  const $ = load(html || "");
  $("script,style,noscript,iframe,form").remove();
  $("br").replaceWith("\n");
  $("p,div,li,h1,h2,h3,h4,section").append("\n");
  return $.root()
    .text()
    .replace(/\u00a0/g, " ")
    .replace(/[\t ]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, limit);
}

const clean = (value, limit = 200) =>
  String(value || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, limit);
function date(value) {
  const match = value?.match(/\b\d{4}-\d{2}-\d{2}\b/)?.[0];
  if (
    match &&
    new Date(`${match}T12:00:00Z`).toISOString().slice(0, 10) === match
  )
    return match;
  throw new Error("Annonsens ansökningsdag saknas eller har ändrat format.");
}

export function parseIdeellaListing(html) {
  const source = JOB_WATCH_SOURCES[0],
    $ = load(html);
  const jobs = $(".single-advert")
    .toArray()
    .map((element) => {
      const card = $(element),
        link = card.find(".title a").first();
      const url = sourceUrl(link.attr("href"), source, true);
      const role = clean(link.text()),
        organization = clean(card.find(".sub-title").text());
      if (!url || !role || !organization)
        throw new Error("Ideella jobbs annonslista har ändrat format.");
      return {
        role,
        organization,
        url,
        location: clean(card.find("li.address").text()),
        deadline: date(card.find("li.date").text()),
        summary: "",
        sourceId: source.id,
      };
    });
  if (
    !jobs.length &&
    !$("h5")
      .toArray()
      .some((e) => /^0 jobb$/u.test(clean($(e).text())))
  )
    throw new Error("Ideella jobbs annonslista kunde inte läsas.");
  const more = $("#load-more");
  if (!more.length) return { jobs, pages: 1 };
  const pages = Number(more.attr("data-total-pages"));
  const nonce = html.match(
    /var ajax_call\s*=\s*\{[^\n]*?"nonce"\s*:\s*"([a-zA-Z0-9]+)"/,
  )?.[1];
  let query;
  try {
    query = JSON.parse(more.attr("data-query"));
  } catch {
    /* Validate below. */
  }
  if (
    !Number.isInteger(pages) ||
    pages < 1 ||
    pages > 30 ||
    !nonce ||
    query?.post_type !== "job"
  )
    throw new Error("Ideella jobbs sidindelning kunde inte läsas.");
  return { jobs, pages, nonce, query };
}

export function ideellaPageBody(listing, page) {
  const body = new URLSearchParams({
    action: "get_newsfeeds_posts",
    total_pages: String(listing.pages),
    current_pages: String(page),
    nonce: listing.nonce,
  });
  function append(value, prefix) {
    for (const [key, item] of Object.entries(value)) {
      if (item && typeof item === "object") append(item, `${prefix}[${key}]`);
      else body.set(`${prefix}[${key}]`, String(item));
    }
  }
  append(listing.query, "query");
  return body;
}

export function parseStockholmListing(html) {
  const source = JOB_WATCH_SOURCES[1],
    $ = load(html);
  const count = Number(
    $(".js-job-ads-filter-form").attr("data-param-ads-count"),
  );
  const jobs = $(".job-ads-list-container > ul > li")
    .toArray()
    .map((element) => {
      const card = $(element),
        link = card.find("h2 a").first();
      const url = sourceUrl(link.attr("href"), source, true),
        role = clean(link.text());
      const organization =
        clean(
          card.find("p").not(".job-ads-application-deadline").first().text(),
        ) || "Stockholms stad";
      if (!url || !role)
        throw new Error("Stockholms stads annonslista har ändrat format.");
      return {
        role,
        organization,
        url,
        location: "Stockholm",
        deadline: date(card.find(".job-ads-application-deadline").text()),
        summary: "",
        sourceId: source.id,
      };
    });
  if (
    !Number.isInteger(count) ||
    count < 0 ||
    count > 500 ||
    (count > 0 && !jobs.length)
  )
    throw new Error("Stockholms stads sidindelning kunde inte läsas.");
  return {
    jobs,
    count,
    pages: jobs.length ? Math.ceil(count / jobs.length) : 1,
  };
}

export function parseWatchAdvertisement(html, job) {
  const $ = load(html),
    ideella = job.sourceId === "ideella-jobb";
  const description = ideella
    ? $("main .content-block .description").first()
    : $(".job-ad__description").first();
  const role = clean(
    ideella
      ? description.siblings(".title").text()
      : $("#job-ad-heading").text(),
  );
  const text = htmlText(description.html());
  if (!role || normalize(role) !== normalize(job.role) || text.length < 100)
    throw new Error("Den fullständiga annonsen kunde inte verifieras.");
  const dateText = ideella
    ? $("main li.date").first().text()
    : $(".job-ad__infobox time").first().attr("datetime");
  const application = ideella
    ? description
        .closest(".single-advert")
        .find("a.btn-theme")
        .filter((_, e) => /ansök/iu.test($(e).text()))
        .first()
    : $(".job-ad__application-info a.btn--primary").first();
  const applicationUrl = safeApplicationUrl(application.attr("href"), job.url);
  return {
    ...job,
    deadline: date(dateText),
    text,
    summary: clean(text, 420),
    ...(applicationUrl ? { applicationUrl } : {}),
  };
}

function statligtAdId(url) {
  return [...new URL(url).pathname.matchAll(/-([1-9]\d{6,9})(?=-|\/$|$)/gu)].at(
    -1,
  )?.[1];
}

export function parseStatligtListing(html) {
  const $ = load(html);
  let tab;
  try {
    tab = JSON.parse($("#__NEXT_DATA__").html()).props.pageProps.data.body
      .jobTab;
  } catch {
    /* Validate the public search model below. */
  }
  const count = tab?.pagination?.totalDisplay;
  if (
    !Array.isArray(tab?.items) ||
    !Number.isInteger(count) ||
    count < 0 ||
    count > 10000 ||
    (count > 0 && !tab.items.length)
  )
    throw new Error("Jobba statligts sökresultat kunde inte läsas.");
  const source = JOB_WATCH_SOURCES.find((s) => s.id === "jobba-statligt");
  const jobs = tab.items.map((item) => {
    const url = sourceUrl(item.url, source, true),
      role = clean(item.heading),
      organization = clean(item.agency);
    if (
      item.modelType !== "GovJobAdPage" ||
      !url ||
      !statligtAdId(url) ||
      !role
    )
      throw new Error("Jobba statligts annonslista har ändrat format.");
    return {
      role,
      organization,
      url,
      location: clean(item.location),
      deadline: "",
      summary: "",
      sourceId: source.id,
    };
  });
  return { jobs, count, filters: tab.search?.searchFilters ?? [] };
}

export function statligtPartitions(listing, params) {
  const leaves = (items) =>
    items.flatMap((item) => (item.items?.length ? leaves(item.items) : [item]));
  for (const key of ["Occupation", "Area", "Agency"]) {
    const filter = listing.filters.find((f) => f.queryName === key);
    if (!Array.isArray(filter?.items)) continue;
    const values = params.get(key)?.split(",");
    const options = values
      ? leaves(filter.items).filter((item) => values.includes(item.value))
      : filter.items;
    const active = (options ?? []).filter(
      (item) =>
        /^\d{1,12}$/u.test(item.value) &&
        Number.isInteger(item.hitCount) &&
        item.hitCount > 0,
    );
    if (
      active.length < 2 ||
      active.reduce((sum, item) => sum + item.hitCount, 0) < listing.count
    )
      continue;
    return active.map((item) => {
      const partition = new URLSearchParams(params);
      // Parent occupation values are headings; the public form sends their leaves.
      partition.set(
        key,
        leaves([item])
          .filter((leaf) => /^\d{1,12}$/u.test(leaf.value) && leaf.hitCount > 0)
          .map((leaf) => leaf.value)
          .join(","),
      );
      return partition;
    });
  }
  throw new Error(
    "Jobba statligts träffgräns nåddes utan ett fullständigt sökurval.",
  );
}

export function parseStatligtAdvertisement(ad, job) {
  const id = statligtAdId(job.url);
  if (
    ad?.id !== id ||
    (ad.removed !== true &&
      (typeof ad.headline !== "string" || !ad.headline.trim()))
  )
    throw new Error(
      "Platsbankens original stämmer inte med Jobba statligts annons.",
    );
  if (ad.removed === true) return null;
  const text =
    ad.description?.text?.trim().slice(0, 60000) ||
    htmlText(ad.description?.text_formatted);
  if (!text || text.length < 100)
    throw new Error("Jobba statligts fullständiga annonsunderlag saknas.");
  const address = ad.workplace_address ?? {};
  const organization =
    clean(ad.employer?.name || ad.employer?.workplace) || job.organization;
  if (!organization)
    throw new Error(
      "Jobba statligts arbetsgivare saknas även i originalannonsen.",
    );
  const applicationUrl = safeApplicationUrl(
    ad.application_details?.url,
    job.url,
  );
  return {
    ...job,
    role: clean(ad.headline),
    organization,
    location: clean(address.municipality || address.city || job.location),
    deadline: ad.application_deadline
      ? date(ad.application_deadline.slice(0, 10))
      : "",
    text,
    summary: clean(text, 420),
    additionalUrls: [
      `https://arbetsformedlingen.se/platsbanken/annonser/${id}`,
    ],
    ...(applicationUrl ? { applicationUrl } : {}),
  };
}

async function scanStatligtSource(source, day, read) {
  const queue = [new URLSearchParams({ display: "250" })],
    jobs = [];
  let requests = 0,
    total = 0,
    covered = 0;
  while (queue.length) {
    const batch = queue.splice(0, 2);
    requests += batch.length;
    if (requests > 100)
      throw new Error(
        "Jobba statligts sökurval kräver för många delhämtningar.",
      );
    const pages = await mapLimit(batch, async (params) => ({
      params,
      listing: parseStatligtListing(await read(`${source.url}?${params}`)),
    }));
    for (const { params, listing } of pages) {
      if (requests === 1) total = listing.count;
      jobs.push(...listing.jobs);
      if (listing.jobs.length < listing.count)
        queue.push(...statligtPartitions(listing, params));
      else covered += listing.count;
    }
  }
  const unique = [...new Map(jobs.map((job) => [job.url, job])).values()];
  if (covered < total)
    throw new Error(
      `Alla delar av Jobba statligts sökurval kunde inte läsas (${covered}/${total}).`,
    );
  const selected = unique.filter(matchesWatchProfile);
  const completed = await mapLimit(selected, async (job) => {
    try {
      const data = JSON.parse(
        await read(
          `https://jobsearch.api.jobtechdev.se/ad/${statligtAdId(job.url)}`,
        ),
      );
      return parseStatligtAdvertisement(data, job);
    } catch (error) {
      if (
        error.cause instanceof SourceHttpError &&
        [404, 410].includes(error.cause.status)
      )
        return null;
      throw error;
    }
  });
  return completed.filter(
    (job) =>
      job && (!job.deadline || job.deadline >= day) && matchesWatchProfile(job),
  );
}

async function mapLimit(values, action) {
  const output = new Array(values.length);
  let index = 0;
  await Promise.all(
    Array.from({ length: Math.min(2, values.length) }, async () => {
      while (index < values.length) {
        const current = index++;
        output[current] = await action(values[current]);
      }
    }),
  );
  return output;
}

class SourceHttpError extends Error {
  constructor(status) {
    super(`HTTP ${status}`);
    this.status = status;
    this.retryable = status === 408 || status >= 500;
  }
}

export async function fetchSourcePage(
  url,
  options = {},
  pause = (milliseconds) =>
    new Promise((resolve) => setTimeout(resolve, milliseconds)),
) {
  const source = JOB_WATCH_SOURCES.find((s) => sourceUrl(url, s));
  const jobTech =
    /^https:\/\/jobsearch\.api\.jobtechdev\.se\/ad\/[1-9]\d{0,23}$/u.test(url);
  const searchApi = /^https:\/\/(?:jobsearch\.api\.jobtechdev\.se\/search|links\.api\.jobtechdev\.se\/joblinks)\?/u.test(url);
  if (!source && !jobTech && !searchApi) throw new Error("Okänd annonskälla.");
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch(url, {
        ...options,
        headers: {
          "User-Agent":
            "Veckoverket-JobWatch/1.0 (+https://github.com/andyCDN/Veckoverket)",
          Accept: "text/html,application/json",
          ...options.headers,
        },
        credentials: "omit",
        redirect: "error",
        signal: AbortSignal.timeout(30000),
      });
      if (!response.ok) throw new SourceHttpError(response.status);
      const text = await response.text();
      if (text.length > 5_000_000)
        throw new Error("Annonskällans svar är för stort.");
      return text;
    } catch (error) {
      const retryable =
        error instanceof SourceHttpError
          ? error.retryable
          : error instanceof TypeError ||
            ["TimeoutError", "AbortError"].includes(error?.name);
      if (!retryable || attempt >= 2) {
        const detail = error?.cause?.code ? ` (${error.cause.code})` : "";
        throw new Error(`${new URL(url).pathname}: ${error.message}${detail}`, {
          cause: error,
        });
      }
      await pause(attempt === 0 ? 1000 : 3000);
    }
  }
}

// Search the public JobTech APIs by relevant professional terms; page through
// each search. JobAd Links only supplies excerpts: always retain the original link.
const searchTerms = [
  "utredare", "handläggare", "strateg", "analytiker", "sakkunnig",
  "projektledare", "projektchef", "samordnare", "verksamhetsutvecklare",
  "organisationsutvecklare", "kommunikatör", "kommunikationsstrateg",
  "public affairs", "policy", "påverkansarbete", "kanslichef",
  "generalsekreterare", "förbundssekreterare", "verksamhetschef",
  "enhetschef", "avdelningschef", "chefssekreterare",
];
const stockholmRegion = "CifL_Rzy_Mku";

function safeOriginalOffentlig(ad) {
  const values = [ad.url, ad.webpage_url,
    ...(Array.isArray(ad.source_links) ? ad.source_links.map(link =>
      typeof link === "string" ? link : link?.url) : [])];
  for (const raw of values) {
    try {
      const url = new URL(raw);
      if (url.protocol === "https:" &&
          ["www.offentligajobb.se", "offentligajobb.se"].includes(url.hostname) &&
          !url.username && !url.password && !url.port &&
          !["/", "/lediga-jobb/", "/lediga-jobb", "/Public/Search.aspx"].includes(url.pathname) &&
          url.href.length <= 2048) {
        url.hash = "";
        return url.href;
      }
    } catch {}
  }
}

export function parseJobTechHit(ad, source, remote = false) {
  if (!ad || typeof ad !== "object" || ad.removed === true) return null;
  const linked = source.id === "offentliga-jobb";
  const url = linked ? safeOriginalOffentlig(ad) :
    /^[1-9]\d{0,23}$/u.test(String(ad.id)) ?
      "https://arbetsformedlingen.se/platsbanken/annonser/" + ad.id : undefined;
  if (!url) return null;
  const address = ad.workplace_address ?? {};
  const role = clean(ad.headline ?? ad.title);
  const organization = clean(ad.employer?.name || ad.employer?.workplace ||
    (typeof ad.employer === "string" ? ad.employer : "") || ad.employer_name);
  const location = clean([address.municipality || address.city || address.region ||
    (typeof ad.location === "string" ? ad.location : ""), remote ? "Möjlig distans (sökfilter)" : ""].filter(Boolean).join(" · "));
  const text = typeof ad.description?.text === "string" ? ad.description.text.trim().slice(0, 60000) :
    typeof ad.description === "string" ? ad.description.trim().slice(0, 60000) :
    htmlText(ad.description?.text_formatted);
  const deadline = ad.application_deadline ? date(String(ad.application_deadline).slice(0, 10)) : "";
  if (!role || !organization || !location) return null;
  const applicationUrl = linked ? undefined : safeApplicationUrl(ad.application_details?.url, url);
  return {
    role, organization, url, location, deadline, sourceId: source.id,
    summary: clean(text, 420),
    ...(!linked && text ? { text } : {}),
    ...(applicationUrl ? { applicationUrl } : {}),
  };
}

export function qualifiedWatchJob(job) {
  const title = job.role || "", text = job.text || "", loc = (job.location || "").replace(/ · Möjlig distans \(sökfilter\)/u,"");
  const hard = /biomedicinsk|(?:it|teknisk|tekniska|bygg|installations|produktions|elektronik|embedded|elkraft|kalkyl|fastighet|anläggnings|gis|data|system|sase|zero trust|infrastruktur)[- ]*(?:projektled|projektchef|samordn|strateg|analytik|handlägg)|(?:projektled|projektchef|samordn|strateg|analytik|handlägg).{0,35}(?:inom it\b|bygg\b|mark och anläggning|fastighet|datacenter|geoteknik|elkraft|teknisk verifiering|tvärbanan|expressbuss|teknisk drift|reservdelslogistik)|underrättelse|vid must|terrorismsektion|toxikolog|miljöriskbedöm|regulatorisk handlägg|förvar|bistånd|insatser äldre|inköp|upphandling|aml|kyc|kvantitativ|redovisning|bygglov|geoteknik|transportavtal|sambandscentral|teknisk sakkunnig|sakkunnig inom el|laborator|smittskydd|zoonos|veterinär|suicidutred|elektromagnet|kärnavfallsfinansiering|facility management|reservdels|fastighets|försvarsindustrin|läkemedelsformulering|konstruktion|kalkylator|sälj|löne|rekryteringskonsult|butik|restaurant|restaurang|hemtjänst|tandvård|kundservice|habiliteringscenter|informationssäkerhet|tillämpad ai|statistiker|funktionsnedsättning vikariat/i;
  if(hard.test(title)) return false;
  const local = /stockholm|sundbyberg|solna|nacka|huddinge|haninge|tyresö|täby|danderyd|lidingö|sollentuna|järfälla|botkyrka|södertälje|salem|vaxholm|värmdö|vallentuna|upplands|sigtuna|nynäshamn|norrtälje|ekerö|österåker|bromma|farsta|kista|hägersten|älvsjö|skarpnäck|skärholmen|vällingby|hässelby|spånga|enskede/i;
  if(!local.test(loc)&&!/helt på distans|100\s*%\s*(?:på )?distans|var som helst i sverige|fully remote|placeringsort.{0,100}stockholm|tjänstgöringsställe.{0,100}stockholm/i.test(text))return false;
  const section = text.match(/(?:^|\n)\s*(?:kvalifikationer|din bakgrund|din profil|vem söker vi|vi söker dig som har|vi söker dig som|kravprofil|krav:)[\s\S]{0,3500}/i)?.[0]||"";
  const required = section.split(/(?:^|\n)\s*(?:det är meriterande|meriterande|följande är meriterande|vi ser gärna|vi ser det som meriterande|dina egenskaper|om arbetsplatsen)/i)[0];
  const broad = /statsvetenskap|samhällsvetenskap|kommunikationsvetenskap|samhällsinriktning|samhällsvetenskaplig|politisk[t]? styrd|offentlig förvaltning/i;
  const narrow = /juristexamen|socionomexamen|doktorsexamen|legitimation som|civilingenjörsexamen|sjuksköterskeexamen|läkarexamen|veterinärexamen|(?:examen|utbildning).{0,100}(?:datateknik|systemvetenskap|datavetenskap|toxikologi|biomedicin|elkraft)|(?:erfarenhet|kunskap).{0,100}(?:kubernetes|openshift|sql och|it-projektledning|byggprojekt|elteknik|nätverksarkitektur|programmering|entreprenadjuridik)/i;
  if(narrow.test(required)&&!broad.test(required))return false;
  const domain=/statsvetenskap|samhällsvetenskap|politisk[ta]? (?:styrd|organisation|process|beslut|ledning)|offentlig (?:förvaltning|styrning|sektor)|kommunal förvaltning|regeringsuppdrag|remiss(?:var|er)|policy(?:arbete|analys|utveckling)|public affairs|intressepolitik|opinionsbildning|civilsamhäll|föreningsliv|ideell(?:a|t)? (?:organisation|sektor|verksamhet|engagemang)|demokrati|folkbildning|kulturpolitik|kulturförvaltning|kulturverksamhet|utbildningspolitik|skolväsendet|hållbarhetsstrateg|klimatpolitik|miljöpolitik|samhällsutveckling|verksamhetsstyrning|nämnd(?:arbete|ärend|administration)|kommunledning|ledningsstöd|beredning av ärenden/i;
  const work=/utredningsarbete|utredningar|handlägga|beslutsunderlag|ta fram underlag|bereda ärenden|analysera|samordna|samverkan|verksamhetsutveckling|strategiskt|projektledning|påverkansarbete|kommunikationsarbete|kommunikationsstrategi|pressarbete|medierelationer|opinionsbildning|leda utveckling|ledarskap|personalansvar/i;
  const strong=/public affairs|policy|intressepolit|opinions|politiskt sakkunnig|föreningssamordn|förbundssekreter|generalsekreter|kanslichef|chefssekreter|kommunikationsstrateg|pressansvar|presschef/i;
  const body=text.slice(0,6000);
  return work.test(body)&&(strong.test(title)||domain.test(body));
}

export async function scanJobTechSource(source, day, read, terms = searchTerms) {
  const linked = source.id === "offentliga-jobb";
  const endpoint = linked ? "https://links.api.jobtechdev.se/joblinks" :
    "https://jobsearch.api.jobtechdev.se/search";
  const searches = terms.flatMap(term => [
    { term, remote: false },
    { term, remote: true },
  ]);
  const results = await mapLimit(searches, async ({term, remote}) => {
    const found = [];
    const params = new URLSearchParams({
      q: linked && remote ? term + " distans" : term,
      limit: "100",
      sort: "pubdate-desc",
    });
    if (!remote) params.set("region", stockholmRegion);
    else if (!linked) params.set("remote", "true");
    for (let offset = 0; offset <= 2000; offset += 100) {
      params.set("offset", String(offset));
      const response = JSON.parse(await read(endpoint + "?" + params));
      const total = response.total?.value ?? response.total;
      if (!Array.isArray(response.hits) || !Number.isInteger(total) || total < 0 ||
          total > 2100 || (offset < total && !response.hits.length))
        throw new Error("JobTechs sökresultat kunde inte läsas fullständigt för " + term);
      for (const ad of response.hits) {
        const job = parseJobTechHit(ad, source, remote && !linked);
        if (job && (!job.deadline || job.deadline >= day) && matchesWatchProfile(job) && (linked || qualifiedWatchJob(job)))
          found.push(job);
      }
      if (offset + response.hits.length >= total) break;
      if (response.hits.length !== 100) throw new Error("Ofullständig JobTech-sida.");
    }
    return found;
  });
  const unique = new Map();
  for (const job of results.flat()) if (!unique.has(job.url)) unique.set(job.url, job);
  return [...unique.values()];
}

// Offentliga Jobb has a public county listing with ASP.NET pagination.
// Read the displayed rows, not a third-party index that may omit the site.
const offentligListingUrl = "https://www.offentligajobb.se/lediga-jobb/stockholms-l%C3%A4n";
function offentligAdUrl(raw) {
  try {
    const url = new URL(raw, offentligListingUrl);
    if (url.protocol === "https:" && url.hostname === "www.offentligajobb.se" &&
        !url.username && !url.password && !url.port &&
        (/^\/jobad\/[^/]+\/?$/iu.test(url.pathname) ||
         (/^\/Public\/AssignmentView\.aspx$/iu.test(url.pathname) && url.searchParams.has("RemoteId")))) {
      url.hash = "";
      return url.href;
    }
  } catch {}
}
export function parseOffentligaListing(html) {
  const $ = load(html);
  const jobs = [];
  let rows = 0;
  let missingLinks = 0;
  $("tr").each((_, tr) => {
    const cells = $(tr).children("td");
    if (cells.length < 4) return;
    const dates = cells.toArray().map(td => clean($(td).text())).filter(value => /^\d{4}-\d{2}-\d{2}$/u.test(value));
    if (dates.length < 2) return;
    const organization = clean(cells.eq(0).text());
    const titleCell = cells.eq(1);
    const heading = titleCell.find("h1,h2,h3,h4,strong,b,.title,.job-title,a").toArray().find(el => clean($(el).text()).length > 2);
    const raw = heading ? clean($(heading).text()) : (htmlText(titleCell.html()).split("\n").find(Boolean) || "").trim();
    const role = clean(raw);
    if (!role || !organization) return;
    rows++;
    const summary = clean(htmlText(titleCell.html()), 420);
    const job = { role, organization, location: "Stockholms län", deadline: date(dates.at(-1)), summary, sourceId: "offentliga-jobb" };
    if (!matchesWatchProfile(job)) return;
    const titleHtml = titleCell.html() || "";
    const attrs = [$(tr).attr("onclick"), titleCell.attr("onclick"), ...titleCell.find("*").toArray().flatMap(el => Object.values($(el).attr() || {}))].filter(Boolean).join(" ");
    const links = [...titleCell.find("a[href]").toArray().map(el => $(el).attr("href")), ...[titleHtml, attrs].flatMap(value => [...value.matchAll(/(?:https:\/\/www\.offentligajobb\.se)?\/jobad\/[^\s"'<>),;]+/giu)].map(m=>m[0]))];
    let url = links.map(offentligAdUrl).find(Boolean);
    if (!url) {
      // The title cell can be a JavaScript link. Accept only one unambiguous
      // GUID associated with that cell; verify the destination title below.
      const ids = [...new Set((titleHtml + " " + attrs).match(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/giu) || [])];
      if (ids.length === 1) url = offentligAdUrl("/jobad/" + ids[0]);
    }
    if (!url) missingLinks++;
    jobs.push({ ...job, url: url || "", row: rows - 1 });
  });
  return { jobs, rows, missingLinks };
}
export function parseOffentligaAdvertisement(html, job) {
  const $ = load(html);
  let structured;
  for (const script of $('script[type="application/ld+json"]').toArray()) {
    try {
      const parsed = JSON.parse($(script).text());
      structured = (Array.isArray(parsed) ? parsed : parsed["@graph"] || [parsed]).find(x => x["@type"] === "JobPosting");
      if (structured) break;
    } catch {}
  }
  const titles = [structured?.title, $("h1").first().text(), $("h2").first().text(), $("title").text()].filter(Boolean).map(normalize);
  if (!titles.some(title => title.includes(normalize(job.role)))) throw new Error("Offentliga Jobbs annonsrubrik stämmer inte med listan.");
  const body = $("main").length ? $("main").first().clone() : $("body").clone();
  body.find("nav,header,footer,aside,.breadcrumb").remove();
  const content = structured?.description ? htmlText(structured.description) : htmlText(body.html());
  if (content.length < 180) throw new Error("Offentliga Jobbs annonstext saknas.");
  const application = $("a[href]").toArray().find(el => /^(?:ansök(?: nu| här| till tjänsten)?|sök jobbet)$/iu.test(clean($(el).text())));
  const applicationUrl = safeApplicationUrl(application ? $(application).attr("href") : "", job.url);
  const deadline = structured?.validThrough ? date(String(structured.validThrough).slice(0,10)) : job.deadline;
  const { row, ...saved } = job;
  return { ...saved, deadline, text: content, summary: clean(content,420), ...(applicationUrl ? {applicationUrl} : {}) };
}
async function scanOffentligaDirect(source, day) {
  const { chromium } = await import("@playwright/test");
  const browser = await chromium.launch({headless:true});
  try {
    const page = await browser.newPage({locale:"sv-SE"});
    await page.goto(offentligListingUrl,{waitUntil:"domcontentloaded",timeout:45000});
    const collected = [];
    const signatures = new Set();
    for(let n=1;n<=50;n++) {
      await page.waitForFunction(() => Array.from(document.querySelectorAll("tr")).some(tr => /\d{4}-\d{2}-\d{2}/.test(tr.innerText)),{},{timeout:20000});
      const listing = parseOffentligaListing(await page.content());
      if (!listing.rows) throw new Error("Offentliga Jobbs publika annonslista saknas.");
      const id = await page.locator("tr").evaluateAll(rows=>rows.map(tr=>tr.textContent).join("|"));
      if (signatures.has(id)) throw new Error("Offentliga Jobbs sidindelning upprepade samma sida.");
      signatures.add(id);
      // Where the portal uses JavaScript instead of a link, click the title
      // cell on the public listing and capture the actual destination.
      for (const job of listing.jobs.filter(j=>j.deadline>=day)) {
        if (!job.url) {
          const matching = page.locator("tr").filter({hasText:job.role}).filter({hasText:job.organization});
          if (await matching.count() !== 1) throw new Error("Offentliga Jobbs annonslänk är tvetydig: "+job.role);
          const title = matching.locator("td").nth(1);
          const before=page.url();
          const popupPromise=page.waitForEvent("popup",{timeout:8000}).catch(()=>null);
          const navPromise=page.waitForURL(url=>url.href!==before,{timeout:8000}).then(()=>page).catch(()=>null);
          await title.click({timeout:8000});
          const target=await Promise.any([popupPromise.then(x=>x||Promise.reject(new Error("no popup"))),navPromise.then(x=>x||Promise.reject(new Error("no navigation")))]).catch(()=>null);
          if (!target) throw new Error("Offentliga Jobbs annonslänk kunde inte öppnas: "+job.role);
          await target.waitForLoadState("domcontentloaded");
          job.url=offentligAdUrl(target.url());
          if (!job.url) throw new Error("Offentliga Jobbs annonslänk kunde inte verifieras.");
          if(target!==page)await target.close();
          else {await page.goBack({waitUntil:"domcontentloaded"});await page.waitForFunction(()=>Array.from(document.querySelectorAll("tr")).some(tr=>/\d{4}-\d{2}-\d{2}/.test(tr.innerText)));}
        }
        collected.push(job);
      }
      console.log("Offentliga Jobb: sida "+n+", "+listing.rows+" rader, "+listing.jobs.length+" yrkesträffar");
      const next = page.getByText(String(n+1),{exact:true}).filter({visible:true}).first();
      if (!(await next.count())) {
        if(n===50)throw new Error("Offentliga Jobbs sidgräns nåddes.");
        break;
      }
      await next.click({timeout:10000});
      await page.waitForFunction(old=>Array.from(document.querySelectorAll("tr")).map(tr=>tr.textContent).join("|")!==old,id,{timeout:20000});
    }
    const unique=[...new Map(collected.map(job=>[job.url,job])).values()];
    const details=await mapLimit(unique,async job=>{
      const detail=await browser.newPage({locale:"sv-SE"});
      try {
        await detail.goto(job.url,{waitUntil:"domcontentloaded",timeout:30000});
        if (!offentligAdUrl(detail.url()))throw new Error("Offentliga Jobbs annons omdirigerades utanför den tillåtna annonsadressen.");
        return parseOffentligaAdvertisement(await detail.content(),{...job,url:detail.url()});
      } finally {await detail.close();}
    });
    return details.filter(job=>(!job.deadline||job.deadline>=day)&&qualifiedWatchJob(job));
  } finally {await browser.close();}
}

export async function scanWatchSource(source, day, read = fetchSourcePage) {
  if (source.id === "offentliga-jobb") return scanOffentligaDirect(source, day);
  if (source.id === "platsbanken") return scanJobTechSource(source, day, read);
  if (source.id === "jobba-statligt")
    return scanStatligtSource(source, day, read);
  const first = await read(source.url);
  let jobs;
  if (source.id === "ideella-jobb") {
    const listing = parseIdeellaListing(first);
    const rest = await mapLimit(
      Array.from({ length: listing.pages - 1 }, (_, i) => i + 2),
      async (page) => {
        const body = await read(
          "https://ideellajobb.se/wp-admin/admin-ajax.php",
          {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: ideellaPageBody(listing, page),
          },
        );
        const response = JSON.parse(body);
        if (typeof response.data !== "string")
          throw new Error("Ideella jobbs nästa sida kunde inte läsas.");
        return parseIdeellaListing(response.data).jobs;
      },
    );
    jobs = [...listing.jobs, ...rest.flat()];
  } else if (source.id === "stockholms-stad") {
    const listing = parseStockholmListing(first);
    const rest = await mapLimit(
      Array.from({ length: listing.pages - 1 }, (_, i) => i + 2),
      async (page) => {
        const html = await read(`${source.url}?sida=${page}&sortera=nyast`);
        return parseStockholmListing(html).jobs;
      },
    );
    jobs = [...listing.jobs, ...rest.flat()];
    if (new Set(jobs.map((job) => job.url)).size < listing.count)
      throw new Error(
        "Alla sidor i Stockholms stads annonslista kunde inte läsas.",
      );
  } else throw new Error("Okänd annonskälla.");
  const unique = [...new Map(jobs.map((job) => [job.url, job])).values()];
  return mapLimit(
    unique.filter((job) => job.deadline >= day && matchesWatchProfile(job)),
    async (job) => parseWatchAdvertisement(await read(job.url), job),
  );
}

export async function refreshWatchFeed(
  previous,
  now = new Date(),
  scan = scanWatchSource,
) {
  const checkedAt = now.toISOString();
  const day = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Stockholm",
  }).format(now);
  const results = await Promise.all(
    JOB_WATCH_SOURCES.map(async (source) => {
      const old = previous.sources?.find((s) => s.id === source.id);
      try {
        const jobs = (await scan(source, day)).filter(
          (job) => !job.deadline || job.deadline >= day,
        );
        return {
          jobs,
          source: {
            id: source.id,
            checkedAt,
            lastSuccessfulAt: checkedAt,
            status: "ok",
            count: jobs.length,
          },
        };
      } catch (error) {
        console.error(
          `${source.name}: ${error instanceof Error ? error.message : "Hämtningen misslyckades."}`,
        );
        const jobs = previous.jobs.filter(
          (job) =>
            job.sourceId === source.id &&
            (!job.deadline || job.deadline >= day),
        );
        return {
          jobs,
          source: {
            id: source.id,
            checkedAt,
            lastSuccessfulAt: old?.lastSuccessfulAt ?? null,
            status: "error",
            count: jobs.length,
          },
        };
      }
    }),
  );
  return {
    ...previous,
    updatedAt: results.some((r) => r.source.status === "ok")
      ? checkedAt
      : previous.updatedAt,
    jobs: [
      ...previous.jobs.filter(
        (job) => !JOB_WATCH_SOURCES.some((s) => s.id === job.sourceId),
      ),
      ...results.flatMap((r) => r.jobs),
    ],
    sources: results.map((r) => r.source),
  };
}
