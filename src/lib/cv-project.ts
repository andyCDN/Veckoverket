import { ATS_AGENT_INSTRUCTION } from "./ats-agent";

export const projectKey = "veckoverket.cv-project.v1";

export function projectHome(id: string) {
  return /^[a-f0-9]{32}$/.test(id)
    ? "https://chatgpt.com/g/g-p-" + id + "/project"
    : "";
}

// Never serialize the job record, form URL, notes or saved ad text.
export function projectTransfer(id: string, source?: string) {
  const home = projectHome(id);
  if (!home || !source) return "";
  try {
    const ad = new URL(source);
    if (ad.protocol !== "https:" || ad.username || ad.password || ad.port ||
        !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(ad.hostname) ||
        /\.(local|internal|localhost)$/.test(ad.hostname) ||
        /@|%40|\/(login|apply|ansok|invite|token|private)(\/|$)/i.test(ad.pathname))
      return "";
    ad.hash = "";
    const params = new URLSearchParams();
    ad.searchParams.forEach((value, key) => {
      if (/^(job_?id|id|refnr|vacancyid|job|currentjobid)$/i.test(key) &&
          /^[\d-]{1,24}$/.test(value)) params.set(key, value);
    });
    ad.search = params.toString();
    if ((ad.pathname === "/" && !ad.search) || ad.href.length > 700) return "";
    const target = new URL(home);
    target.searchParams.set("q", "Ny ansökan från Veckoverket. Följ projektets instruktioner och läs källregistret. Förbered CV, eventuella urvalssvar och brev bara om det efterfrågas. Visa utkast före sparande. Skicka inte in något. " + ATS_AGENT_INSTRUCTION + " Läs annonsen här: " + ad.href);
    return target.href;
  } catch {
    return "";
  }
}

