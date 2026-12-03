import { courseUnits } from "./course";
import { allSteps, stepDone, unitSteps, type CourseFlow, type Step } from "./flow";
import type { AppState, CourseUnit } from "./model";
import { groupPassed, latestAttempt } from "./progress";
import { addDays, dateInZone } from "./schedule";

export const PLAN_WEEKS = 10;

/** Which of the ten calendar weeks each unit belongs to. Week 0 shares the first; the project shares the last. */
export function calendarWeek(unitId: string): number {
  if (unitId === "project") return PLAN_WEEKS;
  const index = Number(unitId.replace("week-", ""));
  return Math.min(PLAN_WEEKS, Math.max(1, index));
}

export function weekDeadline(week: number, startDate: string): string {
  return addDays(startDate, week * 7 - 1);
}

export function unitDeadline(unitId: string, startDate: string): string {
  return weekDeadline(calendarWeek(unitId), startDate);
}

export function targetDate(startDate: string): string {
  return weekDeadline(PLAN_WEEKS, startDate);
}

const daysBetween = (from: string, to: string) =>
  Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) /
      86_400_000,
  );

/** The calendar week containing a date, from 1. Dates after the plan report PLAN_WEEKS + 1. */
export function currentWeek(today: string, startDate: string): number {
  return Math.min(
    PLAN_WEEKS + 1,
    Math.max(1, Math.floor(daysBetween(startDate, today) / 7) + 1),
  );
}

/** "overdue" is past its deadline and still in progress; "late" closed after it. */
export type WeekStatus =
  | "on-time"
  | "late"
  | "overdue"
  | "current"
  | "upcoming";
export type WeekRecord = {
  unitId: string;
  title: string;
  topic: string;
  deadline: string;
  status: WeekStatus;
  /** Whole weeks past the deadline, rounded up: until closing, or until today while open. 0 when not late. */
  lateWeeks: number;
  closedOn: string | null;
  passed: number;
  total: number;
};

function closedOn(unit: CourseUnit, state: AppState): string | null {
  let last = "";
  for (const group of unit.groups) {
    if (!groupPassed(group, state.attempts)) return null;
    const passing = group.assignments
      .map((assignment) => latestAttempt(assignment.id, state.attempts))
      .filter((attempt) => attempt !== undefined)
      .filter((attempt) =>
        attempt.score === null ? attempt.kind === "passed" : attempt.score >= 70,
      )
      .map((attempt) =>
        dateInZone(new Date(attempt.submittedAt), state.settings.timezone),
      )
      .sort()[0]!;
    if (passing > last) last = passing;
  }
  return last || null;
}

export type UnitPlan = {
  /** Plan week, from 1, after the shift from earlier late weeks. */
  week: number;
  deadline: string;
  /** Whole weeks past the deadline, rounded up: until closing, or until today while open. */
  late: number;
};
export type Plan = {
  units: Record<string, UnitPlan>;
  /** Plan length in weeks, PLAN_WEEKS plus the shift. */
  weeks: number;
  targetDate: string;
  /** Weeks everything after a late unit waits behind it: the sum of every late unit's weeks. */
  shift: number;
};

/**
 * The plan with late weeks absorbed. A unit that runs late holds everything
 * after it: each later deadline shifts by the weeks that unit is late, growing
 * while it stays open and fixed once it closes. Later deadlines therefore stay
 * ahead of today, so only one unit can ever be running late. It is derived from
 * recorded close dates, so it gives the same answer every day.
 */
export function planOf(state: AppState, today: string): Plan {
  const start = state.settings.startDate;
  const units: Record<string, UnitPlan> = {};
  let shift = 0;
  for (const unit of courseUnits) {
    const week = calendarWeek(unit.id) + shift;
    const deadline = weekDeadline(week, start);
    let late = 0;
    if (unit.groups.length > 0) {
      const end = closedOn(unit, state) ?? today;
      if (end > deadline) late = Math.ceil(daysBetween(deadline, end) / 7);
    }
    units[unit.id] = { week, deadline, late };
    shift += late;
  }
  return {
    units,
    weeks: PLAN_WEEKS + shift,
    targetDate: weekDeadline(PLAN_WEEKS + shift, start),
    shift,
  };
}

/** Why the plan shifted, naming the late units: "Week 1 is running late", "Week 0 ran late". */
export function shiftReason(
  weeks: { title: string; lateWeeks: number; status: WeekStatus }[],
): string {
  const late = weeks.filter((week) => week.lateWeeks > 0);
  const open = late.find((week) => week.status === "overdue");
  const closed = late.filter((week) => week !== open).map((week) => week.title);
  const parts = [
    closed.length > 0 &&
      `${closed.join(" and ")} ran late`,
    open && `${open.title} is running late`,
  ].filter(Boolean);
  return parts.join(" and ");
}

/** The permanent weekly record: each graded unit against its own deadline. */
export function weekRecord(state: AppState, today: string): WeekRecord[] {
  const week = currentWeek(today, state.settings.startDate);
  const plan = planOf(state, today);
  return courseUnits
    .filter((unit) => unit.groups.length > 0)
    .map((unit) => {
      const { deadline, late, week: unitWeek } = plan.units[unit.id]!;
      const closed = closedOn(unit, state);
      const status: WeekStatus = closed
        ? closed <= deadline
          ? "on-time"
          : "late"
        : today > deadline
          ? "overdue"
          : unitWeek === week
            ? "current"
            : "upcoming";
      return {
        unitId: unit.id,
        title: unit.title,
        topic: unit.topic,
        deadline,
        status,
        lateWeeks: late,
        closedOn: closed,
        passed: unit.groups.filter((group) => groupPassed(group, state.attempts))
          .length,
        total: unit.groups.length,
      };
    });
}

export type OverdueUnit = {
  unit: CourseUnit;
  deadline: string;
  /** Unfinished steps in course order; the first is where to continue. */
  left: Step[];
  minutesLeft: number;
  done: number;
  total: number;
};

/** Units whose deadline has passed with work still unfinished, in course order. */
export function overdueUnits(
  flow: CourseFlow,
  state: AppState,
  today: string,
): OverdueUnit[] {
  const plan = planOf(state, today);
  return courseUnits.flatMap((unit) => {
    const { deadline } = plan.units[unit.id]!;
    if (today <= deadline) return [];
    const steps = unitSteps(flow, unit);
    const left = steps.filter((step) => !stepDone(step, state));
    if (left.length === 0) return [];
    return [
      {
        unit,
        deadline,
        left,
        minutesLeft: left.reduce((sum, step) => sum + step.minutes, 0),
        done: steps.length - left.length,
        total: steps.length,
      },
    ];
  });
}

/** The first unfinished step of the work scheduled for the current calendar week, ignoring anything already overdue. */
export function thisWeekStep(
  flow: CourseFlow,
  state: AppState,
  today: string,
): Step | null {
  const plan = planOf(state, today);
  const week = currentWeek(today, state.settings.startDate);
  if (week > plan.weeks) return null;
  for (const unit of courseUnits) {
    const { week: unitWeek, deadline } = plan.units[unit.id]!;
    if (unitWeek !== week || today > deadline) continue;
    const step = unitSteps(flow, unit).find((item) => !stepDone(item, state));
    if (step) return step;
  }
  return null;
}

export type Pace = {
  week: number;
  deadline: string;
  daysLeftInWeek: number;
  daysLeftInPlan: number;
  targetDate: string;
  /** The finish date before any moves. */
  originalTargetDate: string;
  /** Weeks the plan has shifted behind late units. */
  shift: number;
  doneMinutes: number;
  totalMinutes: number;
  /** Positive when behind the even pace, negative when ahead. */
  behindMinutes: number;
  /** Unfinished work due by the end of this calendar week. */
  dueThisWeekMinutes: number;
  perDayMinutes: number;
  status: "ahead" | "on-pace" | "behind" | "finished";
};

const ON_PACE_SLACK_MINUTES = 45;

export function getPace(
  flow: CourseFlow,
  state: AppState,
  today: string,
): Pace {
  const start = state.settings.startDate;
  const plan = planOf(state, today);
  const week = currentWeek(today, start);
  const boundedWeek = Math.min(week, plan.weeks);
  const deadline = weekDeadline(boundedWeek, start);
  const dayInWeek = Math.min(7, Math.max(0, daysBetween(start, today) % 7));
  const steps = allSteps(flow);
  let doneMinutes = 0;
  let totalMinutes = 0;
  let expected = 0;
  let dueThisWeekMinutes = 0;
  for (const step of steps) {
    const stepWeek = plan.units[step.unitId]!.week;
    const done = stepDone(step, state);
    totalMinutes += step.minutes;
    if (done) doneMinutes += step.minutes;
    if (stepWeek < week) expected += step.minutes;
    else if (stepWeek === week) expected += (step.minutes * dayInWeek) / 7;
    if (!done && stepWeek <= boundedWeek) dueThisWeekMinutes += step.minutes;
  }
  const behindMinutes = Math.round(expected - doneMinutes);
  const daysLeftInWeek = Math.max(1, daysBetween(today, deadline) + 1);
  return {
    week: boundedWeek,
    deadline,
    daysLeftInWeek,
    daysLeftInPlan: Math.max(0, daysBetween(today, plan.targetDate)),
    targetDate: plan.targetDate,
    originalTargetDate: targetDate(start),
    shift: plan.shift,
    doneMinutes,
    totalMinutes,
    behindMinutes,
    dueThisWeekMinutes,
    perDayMinutes: Math.ceil(dueThisWeekMinutes / daysLeftInWeek),
    status:
      doneMinutes >= totalMinutes
        ? "finished"
        : behindMinutes > ON_PACE_SLACK_MINUTES
          ? "behind"
          : behindMinutes < -ON_PACE_SLACK_MINUTES
            ? "ahead"
            : "on-pace",
  };
}

export function formatMinutes(minutes: number): string {
  const rounded = Math.max(0, Math.round(minutes));
  if (rounded < 60) return `${rounded} min`;
  const hours = Math.floor(rounded / 60);
  const rest = rounded % 60;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

export function paceLabel(pace: Pace): string {
  if (pace.status === "finished") return "Course complete";
  if (pace.status === "behind")
    return `${formatMinutes(pace.behindMinutes)} behind`;
  if (pace.status === "ahead")
    return `${formatMinutes(-pace.behindMinutes)} ahead`;
  return "On pace";
}
