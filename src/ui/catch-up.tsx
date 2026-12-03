import { Star } from "lucide-react";
import type { CSSProperties } from "react";
import { formatMinutes, type OverdueUnit } from "../lib/pace";
import { useStudy } from "./context";
import { unitCaption } from "./course-grid";
import { friendlyDate, plural } from "./format";
import { navigate, requestWarmup } from "./route";
import { stickerFor, stickerVars } from "./unit-colors";

/** Past-due units, each with a button that continues at its first unfinished step. */
export function CatchUp({ missed }: { missed: OverdueUnit[] }) {
  const { state } = useStudy();
  const total = missed.reduce((sum, item) => sum + item.minutesLeft, 0);
  const daily = state.settings.weekdayMinutes;
  const days = Math.ceil(total / daily);
  return (
    <section className="catch-up" aria-labelledby="catch-up-title">
      <h2 id="catch-up-title" className="pill-label" data-tone="warn">
        Catch up · {plural(missed.length, "late week")}
      </h2>
      <p className="catch-up-sentence">
        {formatMinutes(total)} of past-due work. At your{" "}
        {formatMinutes(daily)} a day, that is about {plural(days, "study day")}.
      </p>
      <ol className="catch-up-list">
        {missed.map((item) => {
          const step = item.left[0]!;
          const percent = (item.done / item.total) * 100;
          return (
            <li
              key={item.unit.id}
              className="catch-up-row"
              data-unit={item.unit.id}
              style={stickerVars(item.unit.id)}
            >
              <span className="catch-up-mark" aria-hidden>
                {stickerFor(item.unit.id).glyph === "star" ? (
                  <Star size={22} fill="currentColor" strokeWidth={0} />
                ) : (
                  stickerFor(item.unit.id).glyph
                )}
              </span>
              <div className="catch-up-body">
                <span className="card-caption">
                  {unitCaption(item.unit)} · was due{" "}
                  {friendlyDate(item.deadline)}
                </span>
                <h3 className="catch-up-title">{item.unit.topic}</h3>
                <span className="catch-up-meta">
                  {plural(item.left.length, "step")} left ·{" "}
                  {formatMinutes(item.minutesLeft)}
                </span>
                <span className="card-bar" aria-hidden>
                  <span style={{ "--pct": `${percent}%` } as CSSProperties} />
                </span>
              </div>
              <button
                type="button"
                className="button secondary catch-up-go"
                aria-label={`Continue ${unitCaption(item.unit)}: ${step.title}, ${step.minutes} min`}
                onClick={() => {
                  requestWarmup(step.id);
                  navigate({ name: "session", stepId: step.id });
                }}
              >
                <span className="catch-up-go-label">
                  {item.done > 0 ? "Continue" : "Start"}
                </span>
                <span className="catch-up-go-step">
                  {step.title} · {step.minutes} min
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
