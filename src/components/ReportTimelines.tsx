import {
  ASPECT_GLYPHS,
  ASPECT_NAMES,
  POINT_GLYPHS,
  POINT_NAMES,
  formatMoment,
  formatMomentLong,
  type AspectCourse,
  type Body,
  type Moment,
  type ProfectionYear,
  type SearchEvent,
} from "../astro";
import { eventText, layerPointName } from "../eventText";
import { courseAxis, courseRow, place, ticks, type Axis, type AxisChoice } from "../reportTimeline";
import { useSettings, type OrbFilter } from "../settings";

/** Drawn in these units and scaled to the width of the box, as the retrograde timeline. */
const WIDTH = 1000;
const LABEL = 230;
const RIGHT = 12;
const ROW = 22;
const TEXT = 11;
const AXIS_TOP = 22;

const x = (at: number) => LABEL + at * (WIDTH - LABEL - RIGHT);

/** Date lines and their labels over the rows. */
function Ticks({ axis, height }: { axis: Axis; height: number }) {
  return (
    <g className="report-ticks">
      {ticks(axis).map((tick) => (
        <g key={tick.at}>
          <line
            x1={x(tick.at)}
            y1={AXIS_TOP - 4}
            x2={x(tick.at)}
            y2={height}
            className={tick.major ? "major" : undefined}
          />
          <text x={x(tick.at)} y={AXIS_TOP - 8} fontSize={TEXT - 1} textAnchor="middle">
            {tick.label}
          </text>
        </g>
      ))}
    </g>
  );
}

/** The reference moment (or today) as a dashed vertical line, as in the retrograde timeline. */
function ReferenceLine({ axis, moment, label, height }: { axis: Axis; moment: Moment; label: string; height: number }) {
  const at = place(axis, Date.parse(moment.utc));
  if (at < 0 || at > 1) return null;
  return (
    <g className="retro-reference">
      <line x1={x(at)} y1={AXIS_TOP - 2} x2={x(at)} y2={height} />
      <title>
        {label}: {formatMomentLong(moment)}
      </title>
    </g>
  );
}

type CourseProps = {
  courses: AspectCourse[];
  at: Moment;
  start: Moment;
  end: Moment;
  axisChoice: AxisChoice;
  onAxisChoice: (choice: AxisChoice) => void;
  onLive: (utc: string) => void;
};

/**
 * Graphic timeline of the aspect timing report: one row per aspect, its
 * stays within orb as bars in the aspect's colour, each exact pass as a
 * mark that opens the Live Chart, the period shaded and the reference
 * moment as a dashed line. A bar cut off by the axis, or by the time an
 * aspect is followed for, ends in an arrow.
 */
export function CourseTimeline({ courses, at, start, end, axisChoice, onAxisChoice, onLive }: CourseProps) {
  const { settings } = useSettings();
  const hasPeriod = Date.parse(end.utc) > Date.parse(start.utc);
  const axis = courseAxis(courses, at.utc, { start: start.utc, end: end.utc }, axisChoice);
  const height = AXIS_TOP + courses.length * ROW + 6;
  const periodFrom = Math.max(0, place(axis, Date.parse(start.utc)));
  const periodTo = Math.min(1, place(axis, Date.parse(end.utc)));

  return (
    <figure className="report-timeline">
      {hasPeriod && (
        <div className="report-timeline-controls">
          Tidsakse:
          <label className="check">
            <input
              type="radio"
              name="timing-axis"
              checked={axisChoice !== "period"}
              onChange={() => onAxisChoice("courses")}
            />
            Hele forløbene
          </label>
          <label className="check">
            <input
              type="radio"
              name="timing-axis"
              checked={axisChoice === "period"}
              onChange={() => onAxisChoice("period")}
            />
            Kun perioden
          </label>
        </div>
      )}
      <svg viewBox={`0 0 ${WIDTH} ${height}`} role="img" aria-label="Tidslinje over aspekternes forløb">
        {hasPeriod && periodTo > periodFrom && (
          <rect
            className="report-period"
            x={x(periodFrom)}
            y={AXIS_TOP}
            width={x(periodTo) - x(periodFrom)}
            height={height - AXIS_TOP}
          >
            <title>
              Perioden: {formatMoment(start, true)} – {formatMoment(end, true)}
            </title>
          </rect>
        )}
        <Ticks axis={axis} height={height} />
        {courses.map((course, index) => {
          const row = courseRow(course, axis);
          const middle = AXIS_TOP + index * ROW + ROW / 2;
          const color = settings.colors.aspects[course.kind];
          const name = `${layerPointName(course.a)} ${ASPECT_NAMES[course.kind].toLowerCase()} ${layerPointName(course.b)}`;
          return (
            <g key={index} className="report-row">
              {index % 2 === 1 && (
                <rect className="report-stripe" x={0} y={middle - ROW / 2} width={WIDTH} height={ROW} />
              )}
              <text x={LABEL - 8} y={middle + 4} fontSize={TEXT} textAnchor="end">
                <title>{name}</title>
                {course.uncertain ? "≈ " : ""}
                {shortName(course.a)}{" "}
                <tspan className="glyph-inline" fill={color}>
                  {ASPECT_GLYPHS[course.kind]}
                </tspan>{" "}
                {shortName(course.b)}
              </text>
              {row.bars.map((bar, i) => (
                <g key={i}>
                  <rect
                    x={x(bar.from)}
                    y={middle - 5}
                    width={Math.max(x(bar.to) - x(bar.from), 1.5)}
                    height={10}
                    rx={2}
                    fill={color}
                    fillOpacity={0.45}
                  >
                    <title>
                      {name} · inden for orb {stayText(course.periods[bar.stay])}
                    </title>
                  </rect>
                  {bar.openStart && (
                    <path d={`M ${x(bar.from) - 5} ${middle} l 6 -5 v 10 z`} fill={color} fillOpacity={0.7} />
                  )}
                  {bar.openEnd && (
                    <path d={`M ${x(bar.to) + 5} ${middle} l -6 -5 v 10 z`} fill={color} fillOpacity={0.7} />
                  )}
                </g>
              ))}
              {row.exact.map(({ at: exactAt, index: which }) => {
                const moment = course.exact[which];
                return (
                  <path
                    key={moment.utc}
                    className="report-exact"
                    d={`M ${x(exactAt)} ${middle - 7} l 5 7 l -5 7 l -5 -7 z`}
                    fill={color}
                    onClick={() => onLive(moment.utc)}
                  >
                    <title>
                      {name} · eksakt {formatMomentLong(moment)} · klik for Live Chart
                    </title>
                  </path>
                );
              })}
              {(row.exactBefore > 0 || row.exactAfter > 0) && (
                <title>
                  {row.exactBefore > 0 && `${row.exactBefore} eksakt før tidsaksen. `}
                  {row.exactAfter > 0 && `${row.exactAfter} eksakt efter tidsaksen.`}
                </title>
              )}
            </g>
          );
        })}
        <ReferenceLine axis={axis} moment={at} label="Referencetidspunkt" height={height} />
      </svg>
      <figcaption className="muted legend">
        Søjle: inden for orb. ◆: eksakt (klik for Live Chart). ◀ ▶: forløbet fortsætter uden for tidsaksen eller det
        tidsrum, det følges i. Stiplet linje: referencetidspunktet
        {hasPeriod ? "; den skraverede del er perioden" : ""}. Datoerne følger computerens tidszone.
      </figcaption>
    </figure>
  );
}

function stayText(stay: AspectCourse["periods"][number]): string {
  const end = (moment: Moment | null) => (moment ? formatMoment(moment, true) : "uden for det fulgte tidsrum");
  return `${end(stay.enter)} – ${end(stay.leave)}`;
}

/** "T Mars" style: the layer's letter and the point's glyph, for the narrow label column. */
function shortName(point: AspectCourse["a"]): string {
  const letter = point.layer === "transit" ? "T" : point.layer === "progressed" ? "P" : "N";
  const name = point.point === "ascendant" ? "ASC" : point.point === "midheaven" ? "MC" : POINT_NAMES[point.point];
  return `${letter} ${name}`;
}

type YearProps = {
  year: ProfectionYear;
  lord: Body;
  /** Exact transits to the natal Lord of the Year, and by the lord as a transiting planet. */
  toLord: SearchEvent[];
  byLord: SearchEvent[];
  currentMonth: number | null;
  onLive: (utc: string) => void;
};

/**
 * Graphic timeline of the year-lord report: the profection year with its
 * 12 months and their lords, and the exact transits of the report's two
 * transit lists as marks; today as a dashed line when it falls in the year.
 */
export function YearTimeline({ year, lord, toLord, byLord, currentMonth, onLive }: YearProps) {
  const { settings } = useSettings();
  const axis: Axis = {
    from: Date.parse(year.start.utc),
    to: Date.parse(year.end.utc),
  };
  const rows: [string, SearchEvent[]][] = [
    [`Transitter til natal ${POINT_NAMES[lord]}`, toLord],
    [`${POINT_NAMES[lord]} i transit`, byLord],
  ];
  const monthTop = AXIS_TOP;
  const monthHeight = 30;
  const height = monthTop + monthHeight + rows.length * ROW + 8;
  const now: Moment = {
    utc: new Date().toISOString(),
    local: localNow(),
    offsetSeconds: 0,
  };

  const mark = (event: SearchEvent, middle: number) => {
    const cx = x(place(axis, Date.parse(event.utc)));
    const text = `${eventText(event)} · ${formatMomentLong(event.at)} · klik for Live Chart`;
    if (event.type === "aspect") {
      return (
        <circle cx={cx} cy={middle} r={4.5} fill={settings.colors.aspects[event.kind]} className="report-exact">
          <title>{text}</title>
        </circle>
      );
    }
    if (event.type === "station") {
      return (
        <path d={`M ${cx} ${middle - 6} l 5 6 l -5 6 l -5 -6 z`} className="report-exact report-station">
          <title>{text}</title>
        </path>
      );
    }
    return (
      <rect x={cx - 4} y={middle - 4} width={8} height={8} className="report-exact report-sign">
        <title>{text}</title>
      </rect>
    );
  };

  return (
    <figure className="report-timeline">
      <svg viewBox={`0 0 ${WIDTH} ${height}`} role="img" aria-label="Tidslinje for profektionsåret">
        <Ticks axis={axis} height={height} />
        <text x={LABEL - 8} y={monthTop + monthHeight / 2 + 4} fontSize={TEXT} textAnchor="end">
          Månedlige profektioner
        </text>
        {year.months.map((month) => {
          const from = x(place(axis, Date.parse(month.start.utc)));
          const to = x(place(axis, Date.parse(month.end.utc)));
          return (
            <g key={month.number}>
              <rect
                x={from}
                y={monthTop + 3}
                width={Math.max(to - from - 1, 1)}
                height={monthHeight - 6}
                className={`report-month${month.number % 2 ? "" : " even"}${
                  month.number === currentMonth ? " current" : ""
                }`}
              >
                <title>
                  Måned {month.number} · {formatMoment(month.start, true)} – {formatMoment(month.end, true)} ·{" "}
                  {month.house}. hus · månedshersker {POINT_NAMES[month.ruler]}
                </title>
              </rect>
              <text
                x={(from + to) / 2}
                y={monthTop + monthHeight / 2 + 5}
                fontSize={TEXT + 2}
                textAnchor="middle"
                className="glyph-inline"
                fill={settings.colors.bodies[month.ruler]}
                pointerEvents="none"
              >
                {POINT_GLYPHS[month.ruler]}
              </text>
            </g>
          );
        })}
        {rows.map(([label, events], index) => {
          const middle = monthTop + monthHeight + index * ROW + ROW / 2 + 2;
          return (
            <g key={label} className="report-row">
              <text x={LABEL - 8} y={middle + 4} fontSize={TEXT} textAnchor="end">
                {label}
              </text>
              <line x1={x(0)} y1={middle} x2={x(1)} y2={middle} className="retro-axis" />
              {events.map((event, i) => (
                <g key={i} onClick={() => onLive(event.utc)}>
                  {mark(event, middle)}
                </g>
              ))}
            </g>
          );
        })}
        <ReferenceLine axis={axis} moment={now} label="I dag" height={height} />
      </svg>
      <figcaption className="muted legend">
        Hver måned med sin månedshersker. ● eksakt aspekt i aspektets farve, ■ tegnskift, ◆ stationering; peg for
        detaljer, klik for Live Chart. Stiplet linje: i dag.
      </figcaption>
    </figure>
  );
}

/** Now as a local clock reading, `YYYY-MM-DDTHH:MM:SS`, for the tooltip of the today line. */
function localNow(): string {
  const date = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(
    date.getMinutes(),
  )}:${pad(date.getSeconds())}`;
}

type FilterProps = {
  filter: OrbFilter;
  onChange: (filter: OrbFilter) => void;
  /** What the filter keeps, in words. */
  label: string;
};

/** A report's orb filter: a switch and a largest orb in degrees. */
export function OrbFilterControl({ filter, onChange, label }: FilterProps) {
  return (
    <div className="report-controls orb-filter">
      <label className="check">
        <input type="checkbox" checked={filter.on} onChange={(e) => onChange({ ...filter, on: e.target.checked })} />
        {label}
      </label>
      <input
        type="number"
        min={0}
        max={30}
        step={0.25}
        aria-label="Største orb i grader"
        value={filter.max}
        disabled={!filter.on}
        onChange={(e) => {
          const value = e.target.valueAsNumber;
          if (!Number.isFinite(value) || value < 0 || value > 30) return;
          onChange({ ...filter, max: value });
        }}
      />
      °
    </div>
  );
}
