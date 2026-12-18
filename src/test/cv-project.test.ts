import { expect, it } from "vitest";
import { projectTransfer, projectHome } from "../lib/cv-project";

const id = "a".repeat(32);
it("only passes a cleaned job reference to the selected project", () => {
  const url = new URL(projectTransfer(id, "https://example.org/annons?jobId=123&token=secret#private"));
  expect(url.origin).toBe("https://chatgpt.com");
  expect(url.pathname).toBe("/g/g-p-" + id + "/project");
  expect(url.searchParams.get("q")).toContain("https://example.org/annons?jobId=123");
  expect(url.href).not.toMatch(/secret|private/);
});

it("falls back safely without a project or valid listing", () => {
  expect(projectHome("../")).toBe("");
  expect(projectTransfer("", "https://example.org/ad")).toBe("");
  for (const value of ["", "http://example.org/ad", "https://user@example.org/ad", "https://localhost/ad", "javascript:void(0)", "https://example.org/apply/secret"])
    expect(projectTransfer(id, value)).toBe("");
});
