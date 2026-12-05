import type { Body, ProfectionReport } from "./astro";
import type { TimeLordMark } from "./settings";

/** The Time Lord a natal chart marks in Chart Analysis and Planetary Condition, with its words. */
export type MarkedTimeLord = { body: Body; label: string };

/**
 * Which Time Lord to mark at a natal chart. `shown` is the year shown under
 * Profektioner; `current` the year that holds today, which is needed only
 * when the setting asks for it and another year is shown. No mark when the
 * birth time is unknown: the rising sign, and so the Time Lord, is then a
 * guess (as in Solar Return, which has no Time Lord without a birth time).
 */
export function markedTimeLord(
  mark: TimeLordMark,
  shown: ProfectionReport | null,
  current: ProfectionReport | null,
): MarkedTimeLord | null {
  if (mark === "off" || !shown || shown.timeAssumed) return null;
  if (mark === "currentYear") {
    const report = shown.currentAge === shown.year.age ? shown : current;
    if (!report || report.currentAge === null || report.currentAge !== report.year.age) return null;
    return { body: report.year.timeLord, label: "Årets Time Lord" };
  }
  const isCurrent = shown.currentAge === shown.year.age;
  return {
    body: shown.year.timeLord,
    label: isCurrent ? "Årets Time Lord" : `Time Lord, alder ${shown.year.age}`,
  };
}
