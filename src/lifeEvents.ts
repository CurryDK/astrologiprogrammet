// The life events list: grouping by decade, search and order (feedback on
// the list in Live Chart, issue #4). Layout only; no astrological rule.

import type { LifeEvent } from "./astro";

/** A decade's events, e.g. 1980–1989, in the order they are shown. */
export type DecadeGroup = { decade: number; label: string; events: LifeEvent[] };

/** First year of the decade an event falls in: 1987 → 1980. */
export const decadeOf = (year: number): number => Math.floor(year / 10) * 10;

export const decadeLabel = (decade: number): string => `${decade}–${decade + 9}`;

/**
 * Chronological order. What is not known about a date sorts before what is
 * (an event known only by its year comes first in that year), as the
 * database orders them; newest first is the exact reverse.
 */
export function compareEvents(a: LifeEvent, b: LifeEvent): number {
  return (
    a.year - b.year ||
    (a.month ?? 0) - (b.month ?? 0) ||
    (a.day ?? 0) - (b.day ?? 0) ||
    (a.time ?? "").localeCompare(b.time ?? "") ||
    (a.id ?? 0) - (b.id ?? 0)
  );
}

/**
 * Whether an event matches a search: every word of the query must be found
 * in its title (ignoring case) or in its year. Empty matches everything.
 */
export function matchesSearch(event: LifeEvent, query: string): boolean {
  const words = query.toLocaleLowerCase("da-DK").split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const title = event.title.toLocaleLowerCase("da-DK");
  const year = String(event.year);
  return words.every((word) => title.includes(word) || year.includes(word));
}

/**
 * The events that match the query, grouped by decade. Decades without
 * events are left out; groups and events within them follow the order.
 */
export function groupByDecade(events: LifeEvent[], query: string, newestFirst: boolean): DecadeGroup[] {
  const sign = newestFirst ? -1 : 1;
  const sorted = events.filter((e) => matchesSearch(e, query)).sort((a, b) => sign * compareEvents(a, b));
  const groups: DecadeGroup[] = [];
  for (const event of sorted) {
    const decade = decadeOf(event.year);
    let group = groups[groups.length - 1];
    if (!group || group.decade !== decade) {
      group = { decade, label: decadeLabel(decade), events: [] };
      groups.push(group);
    }
    group.events.push(event);
  }
  return groups;
}
