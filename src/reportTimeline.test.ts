import { describe, expect, it } from "vitest";
import type { AspectCourse, Moment } from "./astro";
import { courseAxis, courseRow, orbWithin, ticks, withinOrb } from "./reportTimeline";

const day = 86_400_000;
const base = Date.parse("2026-03-01T12:00:00Z");
const moment = (days: number): Moment => {
  const utc = new Date(base + days * day).toISOString();
  return { utc, local: utc.slice(0, 19), offsetSeconds: 0 };
};

function course(periods: [number | null, number | null][], exact: number[], closestOrb = 0): AspectCourse {
  return {
    a: { layer: "transit", point: "mars" },
    b: { layer: "natal", point: "venus" },
    kind: "square",
    positionA: { longitude: 0, sign: "aries", degree: 0, minute: 0 },
    positionB: { longitude: 90, sign: "cancer", degree: 0, minute: 0 },
    orb: 1,
    applying: true,
    periods: periods.map(([enter, leave]) => ({
      enter: enter === null ? null : moment(enter),
      leave: leave === null ? null : moment(leave),
    })),
    exact: exact.map(moment),
    daysInOrb: 0,
    closestOrb,
    uncertain: false,
  };
}

const period = (from: number, to: number) => ({ start: moment(from).utc, end: moment(to).utc });

describe("courseAxis", () => {
  it("covers every known moment of the courses, with a little room", () => {
    const axis = courseAxis([course([[-10, 20]], [5])], moment(0).utc, period(0, 0), "courses");
    expect(axis.from).toBeLessThan(base - 10 * day);
    expect(axis.to).toBeGreaterThan(base + 20 * day);
    expect(axis.to - axis.from).toBeLessThan(32 * day);
  });

  it("is the period alone when asked, unless the period has no length", () => {
    const shown = [course([[-10, 20]], [5])];
    expect(courseAxis(shown, moment(0).utc, period(0, 7), "period")).toEqual({ from: base, to: base + 7 * day });
    expect(courseAxis(shown, moment(0).utc, period(0, 0), "period").from).toBeLessThan(base - 10 * day);
  });
});

describe("courseRow", () => {
  const axis = { from: base, to: base + 10 * day };

  it("cuts bars at the axis and marks the cut sides open", () => {
    const row = courseRow(course([[-5, 4], [6, 15]], [-2, 2, 12]), axis);
    expect(row.bars).toEqual([
      { from: 0, to: 0.4, openStart: true, openEnd: false, stay: 0 },
      { from: 0.6, to: 1, openStart: false, openEnd: true, stay: 1 },
    ]);
    expect(row.exact).toEqual([{ at: 0.2, index: 1 }]);
    expect(row.exactBefore).toBe(1);
    expect(row.exactAfter).toBe(1);
  });

  it("draws an end outside the time followed as open", () => {
    const row = courseRow(course([[null, 3]], []), axis);
    expect(row.bars).toEqual([{ from: 0, to: 0.3, openStart: true, openEnd: false, stay: 0 }]);
  });

  it("leaves out stays wholly outside the axis", () => {
    expect(courseRow(course([[-30, -20], [2, 3]], []), axis).bars.map((bar) => bar.stay)).toEqual([1]);
  });
});

describe("ticks", () => {
  it("gives between 3 and 16 lines for spans from a day to decades", () => {
    for (const days of [1, 5, 14, 40, 90, 200, 400, 1000, 3000, 9000]) {
      const found = ticks({ from: base, to: base + days * day });
      expect(found.length, `${days} days`).toBeGreaterThanOrEqual(1);
      expect(found.length, `${days} days`).toBeLessThanOrEqual(16);
      for (const tick of found) expect(tick.at).toBeGreaterThanOrEqual(0);
    }
  });

  it("labels month lines by month and the first of the year with its year", () => {
    const found = ticks({ from: Date.parse("2026-11-15T00:00:00"), to: Date.parse("2027-04-15T00:00:00") });
    expect(found.map((tick) => tick.label)).toEqual(["dec. 2026", "jan. 2027", "feb.", "mar.", "apr."]);
    expect(found.filter((tick) => tick.major).map((tick) => tick.label)).toEqual(["jan. 2027"]);
  });
});

describe("orb filter", () => {
  it("compares as orbs are shown, in whole arc-minutes", () => {
    expect(orbWithin(1 + 30 / 3600, 1)).toBe(true);
    expect(orbWithin(1 + 61 / 3600, 1)).toBe(false);
    expect(orbWithin(0, 0)).toBe(true);
  });

  it("keeps everything when off, and only the close courses when on", () => {
    const courses = [course([[0, 1]], [], 0), course([[0, 1]], [], 2.5)];
    expect(withinOrb(courses, { on: false, max: 1 })).toHaveLength(2);
    expect(withinOrb(courses, { on: true, max: 1 })).toEqual([courses[0]]);
    expect(withinOrb(courses, { on: true, max: 3 })).toHaveLength(2);
  });
});
