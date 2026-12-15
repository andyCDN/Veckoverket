export const JOB_WATCH_SOURCES = [
  {
    id: "ideella-jobb",
    name: "Ideella jobb",
    url: "https://ideellajobb.se/jobs/",
  },
  {
    id: "stockholms-stad",
    name: "Stockholms stads jobbdatabas",
    url: "https://jobba.stockholm/lediga-jobb/",
  },
  {
    id: "jobba-statligt",
    name: "Jobba statligt",
    url: "https://www.jobbastatligt.se/sok",
  },
  {
    id: "offentliga-jobb",
    name: "Offentliga Jobb",
    url: "https://www.offentligajobb.se/",
  },
  {
    id: "platsbanken",
    name: "Platsbanken",
    url: "https://arbetsformedlingen.se/platsbanken/",
  },
] as const;

export const JOB_WATCH_PROFILE =
  "Stockholms län (även hybridjobb med lokal placering): utredning, handläggning, projektledning, kommunikation, påverkan och verksamhetsledning.";

export type JobWatchSourceId = (typeof JOB_WATCH_SOURCES)[number]["id"];
export type JobWatchJob = {
  role: string;
  organization: string;
  url: string;
  location: string;
  deadline: string;
  summary: string;
  text?: string;
  sourceId?: JobWatchSourceId;
  additionalUrls?: string[];
  applicationUrl?: string;
};
export type JobWatchSource = {
  id: JobWatchSourceId;
  checkedAt: string;
  lastSuccessfulAt: string | null;
  status: "ok" | "error";
  count: number;
};
export type JobWatchFeed = {
  updatedAt: string | null;
  jobs: JobWatchJob[];
  sources?: JobWatchSource[];
};

/** The watch is restricted to Stockholm County; remote work alone is not a location. */
export function isStockholmLocation(location: string) {
  return typeof location === "string" && /(?:^|[^\p{L}])(?:stockholm(?:s län|s stad)?|sundbyberg|solna|nacka|huddinge|haninge|tyresö|täby|danderyd|lidingö|sollentuna|järfälla|botkyrka|södertälje|salem|vaxholm|värmdö|vallentuna|upplands[- ]bro|upplands väsby|sigtuna|nynäshamn|norrtälje|ekerö|österåker|bromma|farsta|kista|hägersten|älvsjö|skarpnäck|skärholmen|vällingby|hässelby|spånga|enskede|märsta|åkersberga|tumba|tullinge|gustavsberg|handen)(?=$|[^\p{L}])/iu.test(location);
}
