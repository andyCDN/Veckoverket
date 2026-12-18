import { expect, it } from "vitest";
import { jobCardSummary } from "../lib/job-review";
import { reviewText } from "./fixtures/job-review";

it("visar arbetsuppgifter och kvalifikationer skilt från meriter", () => {
  const result = jobCardSummary(reviewText);
  expect(result.duties).toContain("remissvar");
  expect(result.qualifications).toContain("högskoleutbildning");
  expect(result.qualifications).not.toContain("EU-samordning");
  expect(result.merit).toContain("EU-samordning");
});

it("hanterar rubriker på samma rad och tar bort negativa krav", () => {
  const result = jobCardSummary("Arbetsuppgifter: Du skriver rapporter.\nKrav: Du har en examen i ekonomi. Körkort krävs inte.\nMeriterande: Erfarenhet av EU-arbete.");
  expect(result.duties).toBe("Du skriver rapporter.");
  expect(result.qualifications).toBe("Du har en examen i ekonomi.");
  expect(result.merit).toBe("Erfarenhet av EU-arbete.");
});

it("lägger inte till kvalifikationer när det bara finns en kort sammanfattning", () => {
  expect(jobCardSummary("", "Utredningar och remissvar.")).toEqual({
    duties: "Utredningar och remissvar.", qualifications: "", merit: "",
  });
});

it("håller långa annonser korta", () => {
  const result = jobCardSummary("Du leder " + "stora projekt ".repeat(100));
  expect(result.duties.length).toBeLessThanOrEqual(240);
  expect(result.duties.endsWith("…")).toBe(true);
});
