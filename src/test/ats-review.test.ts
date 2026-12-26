import { describe, expect, it } from "vitest";
import { atsKeywordReview, atsPdfSignals } from "../lib/ats-review";
import { compareJobRequirements } from "../lib/job-cv-match";
import { cvAgentPrompt } from "../lib/cv-agent";
import { projectTransfer } from "../lib/cv-project";
import type { AdRequirement } from "../lib/job-review";

const req: AdRequirement[] = [
  { text: "Erfarenhet av intressenthantering och beslutsstöd.", kind: "required" },
  { text: "Projektledning är meriterande.", kind: "preferred" },
];
const cv = "Samordnade intressentdialog under flera år. Beredde beslutsstöd. Projektledning i ideell sektor.";

describe("lokal urvalskontroll", () => {
  it("skiljer ordträff, närliggande uttryck och ej hittade ord", () => {
    const result = atsKeywordReview(req, cv);
    expect(result.hits.find((h) => h.term === "intressenthantering")).toMatchObject({
      kind: "required", status: "related", alternative: "intressentdialog",
    });
    expect(result.hits.find((h) => h.term === "beslutsstöd")?.status).toBe("exact");
    expect(result.hits.find((h) => h.term === "projektledning")?.kind).toBe("preferred");
    expect(atsKeywordReview(req, "Inget relevant underlag.").unseen).toBeGreaterThan(0);
  });

  it("räknar inte negationer som positivt stöd och likställer inte en chefstitel med personalansvar", () => {
    const requirements: AdRequirement[] = [
      { text: "Erfarenhet av personalansvar och projektledning.", kind: "required" },
    ];
    const result = atsKeywordReview(requirements, "Projektledare. Saknar personalansvar. Ingen projektledning.");
    expect(result.hits.find((h) => h.term === "personalansvar")?.status).toBe("unseen");
    expect(result.hits.find((h) => h.term === "projektledning")?.status).toBe("related");
    expect(compareJobRequirements(requirements, ["application:abc"], {
      text: "Tidigare projektledare i flera år. Saknar personalansvar.",
      updatedAt: "2026-01-01T00:00:00Z",
      checks: [],
    })[0].verdict).toBe("review");
  });

  it("returnerar inte en skenpoäng när krav saknas och prioriterar ska-krav", () => {
    expect(atsKeywordReview([], cv).hits).toEqual([]);
    const result = atsKeywordReview([
      { text: "Projektledning meriterande.", kind: "preferred" },
      { text: "Erfarenhet av projektledning krävs.", kind: "required" },
    ], cv);
    expect(result.hits.find((h) => h.term === "projektledning")?.kind).toBe("required");
  });

  it("kontrollerar enkel maskinläsbarhet separat från kompetens", () => {
    expect(atsPdfSignals("[Sida 1]\nErfarenhet\n2021–2025\nnamn@example.org", 1)).toEqual({
      readable: true, emptyPages: 1, years: true, contact: true, headings: true,
    });
    expect(atsPdfSignals("[Sida 1]", 1).readable).toBe(false);
  });

  it("instruerar agenten i båda överlämningarna utan att lägga privat underlag i projektlänken", () => {
    const prompt = cvAgentPrompt({ role: "Test", organization: "Test" }, "Annons");
    const q = new URL(projectTransfer("a".repeat(32), "https://example.org/jobb?token=hemlig")).searchParams.get("q")!;
    for (const text of [prompt, q]) {
      expect(text).toContain("urvalskontroll");
      expect(text).toContain("separat granskningspass");
      expect(text).toContain("maskinläsbarhet");
    }
    expect(q).not.toContain("hemlig");
  });
});
