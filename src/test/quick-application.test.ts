import { expect, it } from "vitest";
import { applicationFlowFixture } from "./fixtures/application-flow";
import { applicationStage, updateApplicationPreparation } from "../lib/application-flow";

it("låter en annonslänk räcka som underlag för ett utkast", () => {
  const draft = applicationFlowFixture().applications![0];
  expect(applicationStage({ ...draft, advertisement: { url: "https://example.org/job", text: "" } })).toBe("cv");
  expect(applicationStage({ ...draft, advertisement: undefined })).toBe("advertisement");
});

it("kan öppna arbetsgivarens sida direkt utan att markera CV eller ansökan som klar", () => {
  const data = applicationFlowFixture();
  const next = updateApplicationPreparation(data, "draft", "application-opened");
  const job = next.applications!.find(item => item.id === "draft")!;
  expect(applicationStage(job)).toBe("send");
  expect(job.status).toBe("draft");
  expect(job.preparation?.cvReadyAt).toBeUndefined();
  expect(applicationStage(data.applications![0])).toBe("cv");
});
