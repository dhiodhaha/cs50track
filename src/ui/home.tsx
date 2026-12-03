import { Check } from "lucide-react";
import { courseUnits } from "../lib/course";
import {
  allSteps,
  nextStep,
  stepDone,
  unitStages,
  unitSteps,
  type Stage,
  type Step,
} from "../lib/flow";
import type { CourseUnit } from "../lib/model";
import {
  currentWeek,
  formatMinutes,
  getPace,
  overdueUnits,
  paceLabel,
  planOf,
  shiftReason,
  thisWeekStep,
  weekRecord,
} from "../lib/pace";
import { dueRecall } from "../lib/recall";
import { sessionSeconds } from "../lib/sessions";
import { CatchUp } from "./catch-up";
import { useStudy } from "./context";
import { CourseGrid, UnitThumb, unitCaption } from "./course-grid";
import { useRecallPool } from "./data";
import { daysUntil, friendlyDate, longDate, plural } from "./format";
import { SHORT_RECALL } from "./recall";
import { navigate, requestWarmup } from "./route";
import { RouteLink } from "./route-link";
import { StageLine } from "./stage-line";
import {
  attemptResult,
  groupByStage,
  latestInGroup,
  stepGroup,
} from "./steps";
import { stickerVars } from "./unit-colors";

/** The last word of the pace label sits on the unit's sticker colour. */
function PaceHeadline({ label }: { label: string }) {
  const cut = label.lastIndexOf(" ") + 1;
  return (
    <>
      {/* Keep "35 h 46 min" on one line; only the space before the last word may break. */}
      {label.slice(0, cut - 1).replaceAll(" ", "\u00a0")}{" "}
      <span className="pace-word">{label.slice(cut)}</span>
    </>
  );
}

export function Home() {
  const { state, flow, today } = useStudy();
  const pace = getPace(flow, state, today);
  const next = nextStep(flow, state);
  const pool = useRecallPool(flow, state);
  const due = pool.ready
    ? dueRecall(state.study, pool.unlocked, today, SHORT_RECALL)
    : [];
  const target = friendlyDate(pace.targetDate, {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  const steps = allSteps(flow);
  const studied = state.sessions.reduce(
    (sum, session) => sum + sessionSeconds(session, new Date()),
    0,
  );
  const stats = (
    <dl className="stat-row" aria-label="Your course so far">
      <div>
        <dt>Finish by</dt>
        <dd>
          {target}
          <span> · {plural(pace.daysLeftInPlan, "day")} left</span>
        </dd>
      </div>
      <div>
        <dt>Study time</dt>
        <dd>{formatMinutes(studied / 60)}</dd>
      </div>
      <div>
        <dt>Steps done</dt>
        <dd>
          {steps.filter((step) => stepDone(step, state)).length} of{" "}
          {steps.length}
        </dd>
      </div>
    </dl>
  );

  if (!next)
    return (
      <section className="home" aria-labelledby="home-title">
        <div className="home-hero">
          <div className="home-now">
            <p className="home-week">Course complete</p>
            <h1 id="home-title" className="home-pace">
              Every step is done
            </h1>
            <p className="home-sentence">
              Your results and dates are on your public record.
            </p>
            <p className="home-recall">
              <a className="button primary large" href="/p">
                Open your record
              </a>
            </p>
          </div>
        </div>
        {stats}
        <CourseGrid currentUnitId={null} />
      </section>
    );

  const unit = courseUnits.find((item) => item.id === next.unitId)!;
  const deadline = planOf(state, today).units[unit.id]!.deadline;
  const left = daysUntil(today, deadline);
  const noun =
    unit.groups.length === 0
      ? "Week ends"
      : unit.id === "project"
        ? "Project due"
        : "Problem set due";
  const missed = overdueUnits(flow, state, today);
  const catchingUp = missed.some((item) => item.unit.id === unit.id);
  const ahead = catchingUp ? thisWeekStep(flow, state, today) : null;
  const aheadUnit = ahead && courseUnits.find((item) => item.id === ahead.unitId)!;
  const daily = state.settings.weekdayMinutes;
  const sentence =
    pace.dueThisWeekMinutes === 0
      ? "Everything due this week is done."
      : pace.perDayMinutes > daily
        ? `${formatMinutes(pace.dueThisWeekMinutes)} left this week, more than your ${formatMinutes(daily)} a day can fit.`
        : `${formatMinutes(pace.dueThisWeekMinutes)} left this week, about ${formatMinutes(pace.perDayMinutes)} a day.`;

  return (
    <section className="home" aria-labelledby="home-title">
      <div className="home-hero">
        <div className="home-now" style={stickerVars(unit.id)}>
          <p className="home-week">
            {unit.title} · {unit.topic}
          </p>
          {left < 0 ? (
            <p className="home-deadline warn">
              {unit.title} was due on {friendlyDate(deadline)}
            </p>
          ) : (
            <p className="home-deadline">
              {noun} {longDate(deadline)} ·{" "}
              {left === 0 ? "due today" : `${plural(left, "day")} left`}
            </p>
          )}

          <h1 id="home-title" className="home-pace" data-status={pace.status}>
            <PaceHeadline label={paceLabel(pace)} />
          </h1>
          <p className="home-sentence">{sentence}</p>

          <StageLine
            stages={unitStages(flow, unit, state)}
            label={`${unit.title} stages`}
            current={next.stage}
          />

          <button
            type="button"
            className="button primary large home-start"
            onClick={() => {
              requestWarmup(next.id);
              navigate({ name: "session", stepId: next.id });
            }}
          >
            Start · {next.title} · {next.minutes} min
          </button>

          {ahead && aheadUnit && (
            <p className="home-recall">
              <button
                type="button"
                className="quiet-link"
                onClick={() => {
                  requestWarmup(ahead.id);
                  navigate({ name: "session", stepId: ahead.id });
                }}
              >
                Skip ahead to this week · {aheadUnit.title}, {aheadUnit.topic}
              </button>
            </p>
          )}

          {due.length > 0 && (
            <p className="home-recall">
              <button
                type="button"
                className="quiet-link"
                onClick={() => navigate({ name: "recall" })}
              >
                Short on time? 10-minute recall
              </button>
            </p>
          )}

          {pace.shift > 0 ? (
            <p className="home-target" data-moved>
              Plan shifted {plural(pace.shift, "week")} because{" "}
              {shiftReason(weekRecord(state, today))}.{" "}
              {plural(pace.daysLeftInPlan, "day")} to {target}, was{" "}
              {friendlyDate(pace.originalTargetDate, {
                day: "numeric",
                month: "long",
              })}
              .
            </p>
          ) : (
            <p className="home-target">
              {plural(pace.daysLeftInPlan, "day")} to {target}.
            </p>
          )}
        </div>

        <aside className="now-card" aria-hidden style={stickerVars(unit.id)}>
          <UnitThumb unitId={unit.id} />
          <div className="now-card-meta">
            <span className="card-caption">Up next · {unitCaption(unit)}</span>
            <span className="now-card-title">{unit.topic}</span>
            <p>{unit.description}</p>
          </div>
        </aside>
      </div>

      {missed.length > 0 && <CatchUp missed={missed} />}
      {stats}
      <ThisWeek unit={unit} next={next} />
      <CourseGrid currentUnitId={unit.id} />
    </section>
  );
}

/** Shelf headings: the stage named once, so the tiles can carry titles instead of ordinals. */
const shelfHeading: Record<Stage, string> = {
  lecture: "Lectures",
  section: "Section",
  shorts: "Shorts",
  problems: "Problem sets",
  project: "Milestones",
};

/** The steps of the unit that holds the next step, one shelf of tiles per stage. */
function ThisWeek({ unit, next }: { unit: CourseUnit; next: Step }) {
  const { state, flow, today } = useStudy();
  const steps = unitSteps(flow, unit);
  const plan = planOf(state, today).units[unit.id]!;
  const label =
    today > plan.deadline
      ? "Catching up"
      : plan.week === currentWeek(today, state.settings.startDate)
        ? "This week"
        : "Up next";
  return (
    <section
      className="this-week"
      aria-labelledby="this-week-title"
      style={stickerVars(unit.id)}
    >
      <h2 id="this-week-title" className="pill-label">
        {label} · {unit.title}, {unit.topic}
      </h2>
      {groupByStage(steps).map((group) => {
        const finished = group.steps.filter((step) =>
          stepDone(step, state),
        ).length;
        const minutes = group.steps.reduce((sum, step) => sum + step.minutes, 0);
        return (
          <section key={group.stage} className="shelf">
            <h3 className="shelf-title">
              {shelfHeading[group.stage]}
              <span className="shelf-meta">
                {finished} of {group.steps.length} done ·{" "}
                {formatMinutes(minutes)}
              </span>
            </h3>
            <ol className="step-grid">
              {group.steps.map((step) => {
                const done = stepDone(step, state);
                const problem = stepGroup(step);
                const result = problem && latestInGroup(problem, state.attempts);
                const isNext = step.id === next.id;
                return (
                  <li key={step.id}>
                    <RouteLink
                      route={{ name: "session", stepId: step.id }}
                      className="step-card"
                      data-stage={step.stage}
                      data-done={done}
                      data-next={isNext}
                    >
                      <span className="step-title">{step.title}</span>
                      <span className="step-foot">
                        <span className="step-meta">
                          {formatMinutes(step.minutes)}
                          {problem &&
                            ` · ${result ? attemptResult(result) : "No result yet"}`}
                        </span>
                        {done && (
                          <span className="tile-chip">
                            <Check size={12} strokeWidth={2.5} aria-hidden />
                            Done
                          </span>
                        )}
                        {isNext && (
                          <span className="tile-chip" data-kind="next">
                            Up next
                          </span>
                        )}
                      </span>
                    </RouteLink>
                  </li>
                );
              })}
            </ol>
          </section>
        );
      })}
    </section>
  );
}
