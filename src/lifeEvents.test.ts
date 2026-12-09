import { describe, expect, it } from "vitest";
import type { LifeEvent } from "./astro";
import { decadeOf, groupByDecade, matchesSearch } from "./lifeEvents";

let nextId = 1;
const event = (title: string, year: number, month: number | null = null, day: number | null = null): LifeEvent => ({
  id: nextId++,
  chartId: 1,
  title,
  year,
  month,
  day,
  time: null,
  zone: null,
  note: "",
});

const events = [
  event("Bryllup", 1988, 6, 18),
  event("Flyttede til Aarhus", 1995),
  event("Første job", 1981, 8, 1),
  event("Skilsmisse", 2003, 2),
  event("Født søn", 1988),
];

describe("life events list", () => {
  it("finds the decade of a year", () => {
    expect(decadeOf(1980)).toBe(1980);
    expect(decadeOf(1989)).toBe(1980);
    expect(decadeOf(2003)).toBe(2000);
  });

  it("groups by decade, oldest first, leaving out empty decades", () => {
    const groups = groupByDecade(events, "", false);
    expect(groups.map((g) => g.label)).toEqual(["1980–1989", "1990–1999", "2000–2009"]);
    expect(groups[0].events.map((e) => e.title)).toEqual(["Første job", "Født søn", "Bryllup"]);
  });

  it("reverses groups and events when newest comes first", () => {
    const groups = groupByDecade(events, "", true);
    expect(groups.map((g) => g.decade)).toEqual([2000, 1990, 1980]);
    expect(groups[2].events.map((e) => e.title)).toEqual(["Bryllup", "Født søn", "Første job"]);
  });

  it("searches by title, ignoring case, and by year", () => {
    expect(matchesSearch(events[0], "bryl")).toBe(true);
    expect(matchesSearch(events[0], "1988")).toBe(true);
    expect(matchesSearch(events[0], "198")).toBe(true);
    expect(matchesSearch(events[0], "aarhus")).toBe(false);
    expect(matchesSearch(events[1], "flyttede 1995")).toBe(true);
    expect(groupByDecade(events, "1988", false).flatMap((g) => g.events.map((e) => e.title))).toEqual([
      "Født søn",
      "Bryllup",
    ]);
    expect(groupByDecade(events, "ingenting", false)).toEqual([]);
  });
});
