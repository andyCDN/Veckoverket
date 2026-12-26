import { describe, expect, it } from "vitest";
import { atsCoverageComparison, atsKeywordReview, atsPdfSignals, atsReviewComplete, requirementPriority, prioritizeRequirements } from "../lib/ats-review";
import { compareApprovedPdfText, inspectPdfPage, pdfTextDiagnostics } from "../lib/ats-pdf-review";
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

  it("viktar formella krav och centrala kompetenser före meriter och generiska uttryck", () => {
    const requirements: AdRequirement[] = [
      { text: "Projektledning är meriterande.", kind: "preferred" },
      { text: "Du är prestigelös.", kind: "required" },
      { text: "Kandidatexamen krävs.", kind: "required" },
      { text: "Erfarenhet av policyanalys.", kind: "required" },
      { text: "Du gillar utmaningar.", kind: "required" },
    ];
    expect(prioritizeRequirements(requirements).map(requirementPriority)).toEqual(["formal", "core", "preferred", "personal", "generic"]);
    const r = atsCoverageComparison(requirements, "Policyarbete. Projektledning.", "Policyanalys. Projektledning.");
    expect(r.before?.weighted.totalWeight).toBe(r.after?.weighted.totalWeight);
    expect(r.after?.weighted.exactWeight).toBe(5);
    expect(r.before?.weighted.exactWeight).toBe(2);
    expect(r.after?.hits.find((h) => h.term === "kandidatexamen")).toMatchObject({ priority: "formal", status: "unseen", weight: 5 });
    expect(atsKeywordReview([{ text: "Erfarenhet av ekonomisk styrning.", kind: "required" }], "Budgetberedning.").hits[0]).toMatchObject({ status: "related" });
    expect(atsKeywordReview([{ text: "Erfarenhet av budgetansvar.", kind: "required" }], "Budgetberedning.").hits[0]).toMatchObject({ status: "unseen" });
  });

  it("mäter fysisk övre tredjedel och signallerar avvikande positioner, inte bevisad layout", () => {
    const result = inspectPdfPage([
      { text: "Erfarenhet", x: 10, y: 30 },
      { text: "Projektledning", x: 10, y: 70 },
      { text: "Utbildning", x: 10, y: 210 },
      { text: "Policyanalys", x: 10, y: 85 },
      { text: "Utanför", x: 150, y: 5 },
    ], 100, 300, 5);
    expect(result.topText).toBe("Erfarenhet\nProjektledning\nPolicyanalys");
    expect(result.outsidePageRuns).toBe(1);
    expect(result.upwardJumps).toBe(2);
    expect(inspectPdfPage([{ text: "Ord", x: 10, y: 20 }], 100, 300, 2).topText).toBeNull();
  });

  it("upptäcker textsignaler, tappade och dubblerade ord samt ändrad ordning", () => {
    expect(pdfTextDiagnostics("Skadad �\nE r f a r e n h e t\nregel-\nverk\n20 25\nSamma långa rad\nSamma långa rad")).toEqual({
      suspectCharacters: 1, adjacentRepeatedLines: 1, isolatedLetterRuns: 1, splitHyphens: 1, splitYears: 1,
    });
    expect(compareApprovedPdfText("CV Projektledning 2024", "[Sida 1]\ncv projektledning 2024")?.sameOrder).toBe(true);
    expect(compareApprovedPdfText("CV Projektledning 2024", "CV 2024 Projektledning")).toMatchObject({ missing: 0, extra: 0, sameOrder: false });
    expect(compareApprovedPdfText("CV Projektledning 2024", "CV CV 2024")).toMatchObject({ missing: 1, extra: 1, sameOrder: false });
    expect(compareApprovedPdfText(null, "CV")).toBeNull();
  });

  it("kontrollerar enkel maskinläsbarhet separat från kompetens", () => {
    expect(atsPdfSignals("[Sida 1]\nErfarenhet\n2021–2025\nnamn@example.org", 1)).toEqual({
      readable: true, emptyPages: 1, years: true, contact: true, headings: true,
    });
    expect(atsPdfSignals("[Sida 1]", 1).readable).toBe(false);
  });

  it("mäter samma annonsord i båda versionerna och skiljer nya, förlorade och ostyrkta ordträffar", () => {
    const result = atsCoverageComparison(req, "Intressentdialog. Beslutsstöd.", "Intressenthantering. Projektledning.");
    expect(result.total).toBe(3);
    expect(result.before).toMatchObject({ exact: 1, related: 1, unseen: 1, percent: 33 });
    expect(result.after).toMatchObject({ exact: 2, related: 0, unseen: 1, percent: 67 });
    expect(result.before?.hits.map((hit) => hit.term)).toEqual(result.after?.hits.map((hit) => hit.term));
    expect(result.gained.map((hit) => hit.term)).toEqual(["intressenthantering", "projektledning"]);
    expect(result.lost.map((hit) => hit.term)).toEqual(["beslutsstöd"]);
    expect(result.newWithoutTextSupport.map((hit) => hit.term)).toEqual(["projektledning"]);
    expect(result.after?.parts).toEqual([
      { kind: "required", total: 2, exact: 1, related: 0 },
      { kind: "preferred", total: 1, exact: 1, related: 0 },
    ]);
  });

  it("visar inte noll procent som ersättning för saknad PDF, bas eller kravlista", () => {
    const missingBefore = atsCoverageComparison(req, null, cv);
    expect(missingBefore.before).toBeNull();
    expect(missingBefore.after?.percent).toBe(67);
    expect(missingBefore.gained).toEqual([]);
    const missingAfter = atsCoverageComparison(req, cv, " ");
    expect(missingAfter.after).toBeNull();
    const missingAd = atsCoverageComparison([], cv, cv);
    expect(missingAd).toMatchObject({ total: 0, before: null, after: null });
  });

  it("kräver faktisk PDF, jämförbart underlag, tekniska signaler och manuell kontroll för slutförd granskning", () => {
    const signals = atsPdfSignals("Erfarenhet\n2021–2025\nnamn@example.org\nProjektledning", 0);
    const comparison = atsCoverageComparison(req, cv, "Projektledning");
    expect(atsReviewComplete(signals, comparison, true, true)).toBe(true);
    expect(atsReviewComplete(signals, comparison, false, true)).toBe(false);
    expect(atsReviewComplete(signals, comparison, true, false)).toBe(false);
    expect(atsReviewComplete(null, comparison, true, true)).toBe(false);
    expect(atsReviewComplete({ ...signals, emptyPages: 1 }, comparison, true, true)).toBe(false);
    expect(atsReviewComplete({ ...signals, contact: false }, comparison, true, true)).toBe(false);
    expect(atsReviewComplete(signals, atsCoverageComparison(req, null, cv), true, true)).toBe(false);
    expect(atsReviewComplete(signals, atsCoverageComparison([], cv, cv), true, true)).toBe(false);
  });

  it("instruerar agenten i båda överlämningarna utan att lägga privat underlag i projektlänken", () => {
    const prompt = cvAgentPrompt({ role: "Test", organization: "Test" }, "Annons");
    const q = new URL(projectTransfer("a".repeat(32), "https://example.org/jobb?token=hemlig")).searchParams.get("q")!;
    for (const text of [prompt, q]) {
      expect(text).toContain("urvalskontroll");
      expect(text).toContain("separat granskningspass");
      expect(text).toContain("maskinläsbarhet");
      expect(text).toContain("ATS-slutkontroll");
      expect(text).toContain("före-värde inte kan mätas");
      expect(text).toContain("räkna om efter-värdet från PDF-texten");
      expect(text).toContain("tre skilda bedömningar");
      expect(text).toContain("övre tredjedelen");
      expect(text).toContain("två interna förbättringspass");
      expect(text).toContain("exakt godkänt CV-utkast");
    }
    expect(q).not.toContain("hemlig");
  });
});
