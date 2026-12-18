import { describe, expect, it } from "vitest";
import { CV_AGENT_URL, cvAgentPrompt } from "../lib/cv-agent";

describe("ansökningsagentens överlämning", () => {
  const application = {
    role: "Utredare",
    organization: "Stadshuset",
    notes: "Privat anteckning",
    advertisement: {
      url: "https://example.org/annons",
      applicationUrl: "https://example.org/ansok",
      text: "Vi söker en analytiker.",
    },
  };

  it("förbereder en ansökan utan att överföra privata anteckningar", () => {
    const prompt = cvAgentPrompt(application, application.advertisement.text);
    for (const word of [
      "$ansokningsagent",
      "Utredare",
      "Stadshuset",
      application.advertisement.url,
      application.advertisement.applicationUrl,
      application.advertisement.text,
      "Canva",
      "personligt brev",
      "urvalsfrågor",
      "Skicka inte in ansökan",
    ]) {
      expect(prompt).toContain(word);
    }
    expect(prompt).not.toContain(application.notes);
    expect(CV_AGENT_URL).toBe("https://chatgpt.com/");
  });

  it("kräver annonstext och begränsar underlaget till 60 000 tecken", () => {
    expect(cvAgentPrompt(application, "   ")).toBe("");
    expect(cvAgentPrompt(application, "x".repeat(61000))).toContain("x".repeat(60000));
    expect(cvAgentPrompt(application, "x".repeat(61000))).not.toContain("x".repeat(60001));
  });
});
