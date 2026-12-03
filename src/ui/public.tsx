import { useQuery } from "@tanstack/react-query";
import { PLAN_WEEKS, currentWeek, shiftReason } from "../lib/pace";
import { publicSummarySchema, type PublicSummary } from "../lib/public";
import "./public.css";

type Week = PublicSummary["weeks"][number];

const statusLabel: Record<Week["status"], { word: string; mark: string }> = {
  "on-time": { word: "On time", mark: "✓" },
  late: { word: "Late", mark: "!" },
  overdue: { word: "Late", mark: "!" },
  current: { word: "This week", mark: "●" },
  upcoming: { word: "Upcoming", mark: "○" },
};

const dateFormat = (options: Intl.DateTimeFormatOptions) => {
  const format = new Intl.DateTimeFormat("en-GB", {
    ...options,
    timeZone: "UTC",
  });
  return (date: string) => format.format(new Date(`${date}T00:00:00Z`));
};
const longDate = dateFormat({ day: "numeric", month: "long", year: "numeric" });
const shortDate = dateFormat({ day: "numeric", month: "short" });

const daysBetween = (from: string, to: string) =>
  Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) /
      86_400_000,
  );

const plural = (count: number, noun: string) =>
  `${count} ${noun}${count === 1 ? "" : "s"}`;

export function countdownText(summary: PublicSummary): string {
  const target = longDate(summary.targetDate);
  const left = daysBetween(summary.today, summary.targetDate);
  if (left > 0) return `Finishing ${target} · ${plural(left, "day")} left`;
  if (left === 0) return `Finishing ${target} · last day`;
  return `Planned finish was ${target}`;
}

const addDays = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000)
    .toISOString()
    .slice(0, 10);

/** The seven days a week covers, ending on its deadline: "8–14 Dec" or "29 Dec – 4 Jan". */
export function weekSpan(deadline: string): string {
  const start = addDays(deadline, -6);
  if (start.slice(0, 7) === deadline.slice(0, 7))
    return `${Number(start.slice(8))}–${shortDate(deadline)}`;
  return `${shortDate(start)} – ${shortDate(deadline)}`;
}

/** Headline count of graded and ungraded course weeks that are closed. */
export function doneText(weeks: Week[]): string {
  const done = weeks.filter((week) => week.closedOn !== null).length;
  if (done === weeks.length) return `All ${weeks.length} weeks done`;
  return `${done} of ${weeks.length} weeks done`;
}

const legendOrder: { status: Week["status"][]; label: string; tone: string }[] =
  [
    { status: ["on-time"], label: "on time", tone: "on-time" },
    { status: ["late"], label: "late", tone: "late" },
    { status: ["overdue"], label: "late, in progress", tone: "overdue" },
    { status: ["current"], label: "this week", tone: "current" },
    { status: ["upcoming"], label: "upcoming", tone: "upcoming" },
  ];

function Progress({ weeks }: { weeks: Week[] }) {
  const legend = legendOrder
    .map((item) => ({
      ...item,
      count: weeks.filter((week) => item.status.includes(week.status)).length,
    }))
    .filter((item) => item.count > 0);
  const label = legend.map((item) => `${item.count} ${item.label}`).join(", ");
  return (
    <div className="pub-progress">
      <ol className="pub-bar" aria-label={label}>
        {weeks.map((week) => (
          <li key={week.unitId} data-status={week.status} title={week.title} />
        ))}
      </ol>
      <p className="pub-legend" aria-hidden="true">
        {legend.map((item) => (
          <span key={item.tone} data-status={item.tone}>
            {item.count} {item.label}
          </span>
        ))}
      </p>
    </div>
  );
}

export function hoursText(minutes: number): string {
  const hours = Math.round(minutes / 6) / 10;
  return `${hours} ${hours === 1 ? "hour" : "hours"}`;
}

async function loadPublic(signal: AbortSignal): Promise<PublicSummary | null> {
  const response = await fetch("/api/public", { signal, cache: "no-cache" });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error("The record could not be loaded.");
  return publicSummarySchema.parse(await response.json());
}

function Home() {
  return (
    <p className="pub-home">
      <a href="/">CS50Track</a>
    </p>
  );
}

function WeekRow({ week }: { week: Week }) {
  const { word, mark } = statusLabel[week.status];
  return (
    <li className="pub-week" data-status={week.status}>
      <div className="pub-week-name">
        <h3>{week.title}</h3>
        <p>{week.topic}</p>
      </div>
      <p className="pub-week-due">
        <span className="sr-only">Due </span>
        {weekSpan(week.deadline)}
      </p>
      <p className="pub-week-status">
        <span className="pub-mark" aria-hidden="true">
          {mark}
        </span>
        <strong>
          {word}
          {week.lateWeeks > 0 && ` ${week.lateWeeks} wk`}
        </strong>
        {week.status === "overdue" ? <span> · in progress</span> : null}
        {week.closedOn ? (
          <span> · closed {shortDate(week.closedOn)}</span>
        ) : null}
      </p>
    </li>
  );
}

export function PublicPage() {
  const record = useQuery({
    queryKey: ["public-record"],
    queryFn: ({ signal }) => loadPublic(signal),
  });
  if (record.isPending)
    return (
      <main className="pub" aria-busy="true">
        <p className="pub-note">Loading the record…</p>
      </main>
    );
  if (record.isError)
    return (
      <main className="pub">
        <p className="pub-note">The record could not be loaded.</p>
        <button type="button" onClick={() => void record.refetch()}>
          Try again
        </button>
        <Home />
      </main>
    );
  const summary = record.data;
  if (!summary)
    return (
      <main className="pub">
        <h1>This progress page is private.</h1>
        <Home />
      </main>
    );
  return (
    <main className="pub">
      <header>
        <p className="pub-eyebrow">
          {summary.name
            ? `${summary.name} · CS50x`
            : "CS50x · Harvard's intro to computer science"}
        </p>
        <h1>{doneText(summary.weeks)}</h1>
        <Progress weeks={summary.weeks} />
        <div className="pub-finish">
          <p className="pub-countdown">{countdownText(summary)}</p>
          <p className="pub-shift">
            Study week{" "}
            {Math.min(
              summary.planWeeks,
              currentWeek(summary.today, summary.startDate),
            )}{" "}
            of {summary.planWeeks}.
            {summary.planWeeks > PLAN_WEEKS &&
              ` Shifted ${plural(summary.planWeeks - PLAN_WEEKS, "week")} because ${shiftReason(summary.weeks)}.`}
          </p>
        </div>
      </header>
      <ol className="pub-weeks" aria-label="Weekly record">
        {summary.weeks.map((week) => (
          <WeekRow key={week.unitId} week={week} />
        ))}
      </ol>
      <p className="pub-totals">
        {plural(summary.stepsDone, "step")} done ·{" "}
        {plural(summary.activeDays, "day")} active ·{" "}
        {hoursText(summary.studyMinutes)} studied
      </p>
      <p className="pub-note">
        Each week is on time or late against its own deadline, and a late week
        shifts the weeks after it. Results are recorded by the learner from
        CS50's own checker.
      </p>
      <Home />
    </main>
  );
}
