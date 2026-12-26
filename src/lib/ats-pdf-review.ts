// Local, heuristic diagnostics: PDF geometry is not proof of correct reading order.
export type PositionedRun = { text: string; x: number; y: number };
export type PdfInspection = {
  topText: string | null;
  positionedRuns: number;
  totalRuns: number;
  outsidePageRuns: number;
  upwardJumps: number;
};

export function inspectPdfPage(runs: PositionedRun[], width: number, height: number, totalRuns: number): PdfInspection {
  const valid = runs.filter(({ x, y }) => Number.isFinite(x) && Number.isFinite(y));
  const inside = (r: PositionedRun) => r.x >= -2 && r.x <= width + 2 && r.y >= -2 && r.y <= height + 2;
  const upper = valid.filter((r) => inside(r) && r.y <= height / 3).sort((a, b) => a.y - b.y);
  const rows: { y: number; runs: PositionedRun[] }[] = [];
  for (const r of upper) {
    const row = rows.at(-1);
    if (row && Math.abs(r.y - row.y) <= 3) row.runs.push(r);
    else rows.push({ y: r.y, runs: [r] });
  }
  let upwardJumps = 0;
  for (let i = 1; i < valid.length; i++) {
    if (valid[i - 1].y - valid[i].y > Math.max(20, height * .05)) upwardJumps++;
  }
  return {
    topText: valid.length && valid.length === totalRuns && width > 0 && height > 0
      ? rows.map((row) => row.runs.sort((a, b) => a.x - b.x).map((r) => r.text).join(" ")).join("\n")
      : null,
    positionedRuns: valid.length,
    totalRuns,
    outsidePageRuns: valid.filter((r) => !inside(r)).length,
    upwardJumps,
  };
}

const stripMarkers = (text: string) => text.replace(/^\[(?:Sida|Bild) \d+\]\s*$/gmu, "");
const tokens = (text: string) => stripMarkers(text).normalize("NFKC").toLocaleLowerCase("sv-SE").match(/[\p{L}\p{N}]+/gu) ?? [];
const counts = (words: string[]) => {
  const result = new Map<string, number>();
  for (const word of words) result.set(word, (result.get(word) ?? 0) + 1);
  return result;
};
export function pdfTextDiagnostics(text: string) {
  const plain = stripMarkers(text);
  const lines = plain.split(/\n/).map((line) => line.trim()).filter(Boolean);
  return {
    suspectCharacters: (plain.match(/[\uFFFD\p{Co}]/gu) ?? []).length,
    adjacentRepeatedLines: lines.filter((line, i) => line.length >= 12 && i > 0 && line === lines[i - 1]).length,
    isolatedLetterRuns: (plain.match(/(?:^|[^\p{L}])(?:\p{L}[ \t]+){3,}\p{L}(?!\p{L})/gu) ?? []).length,
    splitHyphens: (plain.match(/\p{L}[-‐\u00AD][ \t]*\n[ \t]*\p{L}/gu) ?? []).length,
    splitYears: (plain.match(/\b(?:19|20)[ \t]+\d{2}\b|\b(?:19|20)\d[ \t]+\d\b/gu) ?? []).length,
  };
}

/** Compare actual approved text, not the general profile. Normalized tokens are not a visual comparison. */
export function compareApprovedPdfText(expected: string | null, actual: string) {
  const original = tokens(expected ?? "");
  if (!original.length) return null;
  const exported = tokens(actual);
  const expectedCounts = counts(original), actualCounts = counts(exported);
  let missing = 0, extra = 0;
  const missingExamples: string[] = [], extraExamples: string[] = [];
  for (const [word, count] of expectedCounts) {
    const difference = Math.max(0, count - (actualCounts.get(word) ?? 0));
    missing += difference;
    if (difference && missingExamples.length < 8) missingExamples.push(word);
  }
  for (const [word, count] of actualCounts) {
    const difference = Math.max(0, count - (expectedCounts.get(word) ?? 0));
    extra += difference;
    if (difference && extraExamples.length < 8) extraExamples.push(word);
  }
  const sameOrder = original.length === exported.length && original.every((word, i) => word === exported[i]);
  return { expectedTokens: original.length, actualTokens: exported.length, missing, extra, missingExamples, extraExamples, sameOrder };
}
