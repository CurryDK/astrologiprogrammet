import { describe, expect, it } from "vitest";
import type { Body, ProfectionReport } from "./astro";
import { markedTimeLord } from "./timeLordMark";

function report(age: number, currentAge: number | null, timeLord: Body, timeAssumed = false): ProfectionReport {
  return {
    year: { age, timeLord } as ProfectionReport["year"],
    currentAge,
    currentMonth: null,
    timeAssumed,
  };
}

describe("markedTimeLord", () => {
  const now = report(40, 40, "mars");
  const later = report(42, 40, "venus");

  it("marks the shown year, named as this year's when it holds today", () => {
    expect(markedTimeLord("shownYear", now, null)).toEqual({ body: "mars", label: "Årets Time Lord" });
    expect(markedTimeLord("shownYear", later, null)).toEqual({ body: "venus", label: "Time Lord, alder 42" });
  });

  it("keeps the current year whichever year is shown", () => {
    expect(markedTimeLord("currentYear", later, now)).toEqual({ body: "mars", label: "Årets Time Lord" });
    expect(markedTimeLord("currentYear", now, null)).toEqual({ body: "mars", label: "Årets Time Lord" });
    expect(markedTimeLord("currentYear", later, null)).toBeNull();
  });

  it("marks nothing when switched off or the birth time is unknown", () => {
    expect(markedTimeLord("off", now, now)).toBeNull();
    expect(markedTimeLord("shownYear", report(40, 40, "mars", true), null)).toBeNull();
    expect(markedTimeLord("shownYear", null, null)).toBeNull();
  });
});
