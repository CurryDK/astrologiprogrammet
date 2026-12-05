// Layout of the graphic timelines of the aspect timing report and the
// year-lord report. Suggested, not separately approved, in the decision of
// 18 November 2026 ("grafisk aspekttidslinje"); the drawing is not fixed by
// any document, so everything here is a stated choice. Positions are
// fractions of the axis: 0 is its left end, 1 its right end.

import type { AspectCourse } from "./astro";

const DAY = 86_400_000;

/** A time axis in milliseconds since 1970. */
export type Axis = { from: number; to: number };

/** Where a moment stands on the axis, 0–1; outside it when it lies beyond. */
export function place(axis: Axis, ms: number): number {
  return axis.to > axis.from ? (ms - axis.from) / (axis.to - axis.from) : 0.5;
}

const clamp = (value: number) => Math.min(Math.max(value, 0), 1);

/** One stay within orb, cut to the axis. An open side runs past the axis or past what is followed. */
export type CourseBar = {
  from: number;
  to: number;
  /** The stay begins before the left end of the bar: at the axis edge, or before the time followed. */
  openStart: boolean;
  openEnd: boolean;
  /** Index of the stay in the course's periods. */
  stay: number;
};

export type CourseRow = {
  bars: CourseBar[];
  /** Exact passes on the axis, with their index in the course. */
  exact: { at: number; index: number }[];
  /** Exact passes cut off by the axis, before and after it. */
  exactBefore: number;
  exactAfter: number;
};

export type AxisChoice = "courses" | "period";

/**
 * The axis of the timing report. "courses": everything known of the shown
 * courses, the period and the reference moment, with a little room at the
 * ends. "period": the chosen period alone; a period of no length (the
 * aspects active at one moment) falls back to the courses.
 */
export function courseAxis(
  courses: AspectCourse[],
  reference: string,
  period: { start: string; end: string },
  choice: AxisChoice,
): Axis {
  const start = Date.parse(period.start);
  const end = Date.parse(period.end);
  if (choice === "period" && end > start) return { from: start, to: end };
  const moments = [Date.parse(reference), start, end];
  for (const course of courses) {
    for (const stay of course.periods) {
      if (stay.enter) moments.push(Date.parse(stay.enter.utc));
      if (stay.leave) moments.push(Date.parse(stay.leave.utc));
    }
    for (const exact of course.exact) moments.push(Date.parse(exact.utc));
  }
  let from = Math.min(...moments);
  let to = Math.max(...moments);
  // At least a day, so a single moment still has an axis.
  if (to - from < DAY) {
    const middle = (from + to) / 2;
    from = middle - DAY / 2;
    to = middle + DAY / 2;
  }
  const room = (to - from) * 0.03;
  return { from: from - room, to: to + room };
}

/** The bars and exact passes of one course on the axis. */
export function courseRow(course: AspectCourse, axis: Axis): CourseRow {
  const bars: CourseBar[] = [];
  course.periods.forEach((stay, index) => {
    const enter = stay.enter ? place(axis, Date.parse(stay.enter.utc)) : -Infinity;
    const leave = stay.leave ? place(axis, Date.parse(stay.leave.utc)) : Infinity;
    if (leave < 0 || enter > 1) return;
    bars.push({
      from: clamp(enter),
      to: clamp(leave),
      openStart: enter < 0,
      openEnd: leave > 1,
      stay: index,
    });
  });
  const row: CourseRow = { bars, exact: [], exactBefore: 0, exactAfter: 0 };
  course.exact.forEach((moment, index) => {
    const at = place(axis, Date.parse(moment.utc));
    if (at < 0) row.exactBefore += 1;
    else if (at > 1) row.exactAfter += 1;
    else row.exact.push({ at, index });
  });
  return row;
}

/** A line across the axis with its date text. */
export type Tick = { at: number; label: string; major: boolean };

const MONTHS = ["jan.", "feb.", "mar.", "apr.", "maj", "jun.", "jul.", "aug.", "sep.", "okt.", "nov.", "dec."];

/**
 * Date lines for the axis, in the computer's time zone: days, weeks,
 * months, quarters or years, whichever gives about 4 to 14 lines. A year
 * line is major, and so is a month line when the lines are days or weeks.
 */
export function ticks(axis: Axis): Tick[] {
  const span = (axis.to - axis.from) / DAY;
  const result: Tick[] = [];
  const push = (date: Date, label: string, major: boolean) => {
    const at = place(axis, date.getTime());
    if (at >= 0 && at <= 1) result.push({ at, label, major });
  };
  const first = new Date(axis.from);
  if (span <= 21) {
    const step = span <= 8 ? 1 : 2;
    const date = new Date(first.getFullYear(), first.getMonth(), first.getDate() + 1);
    while (date.getTime() <= axis.to) {
      push(date, `${date.getDate()}. ${MONTHS[date.getMonth()]}`, date.getDate() === 1);
      date.setDate(date.getDate() + step);
    }
    return result;
  }
  if (span <= 100) {
    // Mondays, every other one beyond two months.
    const step = span <= 60 ? 7 : 14;
    const date = new Date(first.getFullYear(), first.getMonth(), first.getDate() + 1);
    while (date.getDay() !== 1) date.setDate(date.getDate() + 1);
    while (date.getTime() <= axis.to) {
      push(date, `${date.getDate()}. ${MONTHS[date.getMonth()]}`, false);
      date.setDate(date.getDate() + step);
    }
    return result;
  }
  const months = span <= 450 ? 1 : span <= 4 * 365 ? 3 : span <= 15 * 365 ? 12 : 60;
  const date = new Date(first.getFullYear(), first.getMonth() + 1, 1);
  while (date.getMonth() % months !== 0) date.setMonth(date.getMonth() + 1);
  if (months >= 12) {
    while (date.getFullYear() % (months / 12) !== 0) date.setFullYear(date.getFullYear() + 1);
  }
  while (date.getTime() <= axis.to) {
    const january = date.getMonth() === 0;
    // The first line names its year too, so the axis can be read without a January on it.
    const withYear = january || result.length === 0;
    const label =
      months >= 12
        ? String(date.getFullYear())
        : withYear
          ? `${MONTHS[date.getMonth()]} ${date.getFullYear()}`
          : MONTHS[date.getMonth()];
    push(date, label, january);
    date.setMonth(date.getMonth() + months);
  }
  return result;
}

/** Courses whose closest approach in the period is within `maxOrb` degrees. */
export function withinOrb(courses: AspectCourse[], filter: { on: boolean; max: number }): AspectCourse[] {
  if (!filter.on) return courses;
  return courses.filter((course) => orbWithin(course.closestOrb, filter.max));
}

/**
 * An orb against the filter as the program shows orbs, truncated to whole
 * arc-minutes: a filter of 1° keeps an aspect shown as 1°00'.
 */
export function orbWithin(orb: number, max: number): boolean {
  return Math.floor(orb * 60 + 1e-9) <= Math.round(max * 60);
}
