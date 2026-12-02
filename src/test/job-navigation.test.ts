import { describe, expect, it } from "vitest";
import {
  nextJobNavigation,
  readJobNavigation,
  type JobNavigation,
} from "../lib/use-job-navigation";

const navigation = (): JobNavigation => ({
  tab: "applications",
  lane: "waiting",
  query: "Kommunen",
  detailId: null,
  lastId: null,
  scrolls: { applications: 450, "watch:review": 800, report: 200 },
  watchView: "review",
  reportMonth: "2026-10",
  pickWeek: "2026-11-30",
});

describe("navigering mellan jobbvyns översikter och ansökningar", () => {
  for (const tab of ["applications", "watch", "report"] as const) {
    it(`återvänder till ${tab} med samma filter och position`, () => {
      const before = { ...navigation(), tab };
      const opened = nextJobNavigation(before, { detailId: "first" });
      expect(opened).toMatchObject({
        tab: "applications",
        detailId: "first",
        lastId: "first",
        returnTo: tab,
      });
      const returned = nextJobNavigation(opened, {
        tab: opened.returnTo,
        detailId: null,
      });
      expect(returned).toEqual({ ...before, lastId: "first" });
      expect(before.detailId).toBeNull();
    });
  }

  it("behåller ursprunget när nästa ansökan öppnas från en detaljvy", () => {
    const first = nextJobNavigation(
      { ...navigation(), tab: "watch" },
      { detailId: "first" },
    );
    expect(nextJobNavigation(first, { detailId: "second" })).toMatchObject({
      detailId: "second",
      lastId: "second",
      returnTo: "watch",
    });
  });

  it("stänger detaljen vid ett huvudval utan att tappa sökning eller rapportmånad", () => {
    const opened = nextJobNavigation(navigation(), { detailId: "first" });
    const next = nextJobNavigation(opened, { tab: "watch" });
    expect(next).toEqual({ ...navigation(), tab: "watch", lastId: "first" });
    expect(
      nextJobNavigation(opened, { tab: "applications" }).detailId,
    ).toBeNull();
  });

  it("bevarar tillbakavägen till veckan vid uppdatering av arbetssteget", () => {
    const state = {
      ...navigation(),
      detailId: "first",
      returnTo: "week" as const,
    };
    expect(nextJobNavigation(state, { lane: "todo" }).returnTo).toBe("week");
    expect(nextJobNavigation(state, { detailId: "second" }).returnTo).toBe(
      "week",
    );
  });

  it("återställer både granskningsfilter och tillbakaväg efter omladdning", () => {
    const opened = nextJobNavigation(
      { ...navigation(), tab: "watch", watchView: "excluded" },
      { detailId: "first" },
    );
    expect(readJobNavigation(JSON.stringify(opened))).toEqual(opened);
    expect(
      readJobNavigation(JSON.stringify({ ...navigation(), watchAll: true })),
    ).toMatchObject({ watchAll: true });
  });

  it("rensar en gammal dold detalj när en översikt ska visas", () => {
    expect(
      readJobNavigation(
        JSON.stringify({
          ...navigation(),
          tab: "report",
          detailId: "first",
          returnTo: "watch",
        }),
      ),
    ).toEqual({ ...navigation(), tab: "report" });
  });

  it("ignorerar ogiltiga värden i sparad navigering", () => {
    for (const patch of [
      { returnTo: "admin" },
      { watchView: "all" },
      { returnTo: [] },
      { watchView: false },
    ])
      expect(
        readJobNavigation(JSON.stringify({ ...navigation(), ...patch })),
      ).toBeNull();
  });
});
