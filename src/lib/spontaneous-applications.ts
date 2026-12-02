import type { AppData } from "./types";
import { planningBoundary, uid } from "./date";
import { isLocalDate } from "./google-time";
import { saveApplication } from "./applications";
import { applicationSentDate } from "./activity-report";

export type SpontaneousApplicationInput = {
  organization: string;
  role: string;
  appliedOn: string;
  location: string;
};
const normalized = (value: string) =>
  value.trim().replace(/\s+/gu, " ").toLocaleLowerCase("sv-SE");

export function registerSpontaneousApplication(
  data: AppData,
  input: SpontaneousApplicationInput,
  now = new Date(),
): AppData {
  const organization = input.organization.trim(),
    role = input.role.trim(),
    location = input.location.trim();
  if (!organization || !role || organization.length > 200 || role.length > 200)
    throw new Error(
      "Ange arbetsgivare och yrkesroll, högst 200 tecken vardera.",
    );
  if (location.length > 200)
    throw new Error("Arbetsorten får vara högst 200 tecken.");
  if (
    !isLocalDate(input.appliedOn) ||
    input.appliedOn > planningBoundary(now).date
  )
    throw new Error("Ange datumet då du skickade ansökan, senast idag.");
  const applications = data.applications ?? [];
  if (applications.length >= 10000) throw new Error("Jobbregistret är fullt.");
  if (
    applications.some(
      (app) =>
        app.applicationType === "spontaneous" &&
        normalized(app.organization) === normalized(organization) &&
        normalized(app.role) === normalized(role) &&
        applicationSentDate(app) === input.appliedOn,
    )
  )
    throw new Error(
      "Den spontanansökan är redan registrerad för samma arbetsgivare, yrkesroll och datum.",
    );
  const application = saveApplication(
    undefined,
    {
      id: uid(),
      applicationType: "spontaneous",
      organization,
      role,
      location,
      appliedOn: input.appliedOn,
      status: "sent",
      deadline: "",
      nextAction: "",
      followUpDate: "",
      notes: "",
      history: [
        {
          id: uid(),
          kind: "status",
          status: "sent",
          date: input.appliedOn,
          recordedAt: now.toISOString(),
          notes: "Spontanansökan skickad.",
        },
      ],
    },
    now,
  );
  return { ...data, applications: [...applications, application] };
}
