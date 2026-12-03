import { describe, expect, it } from "vitest";
import { doneText, weekSpan } from "./public";

const week = (closedOn: string | null) => ({
  unitId: "u",
  title: "Week",
  topic: "T",
  deadline: "2026-11-23",
  status: "upcoming" as const,
  lateWeeks: 0,
  closedOn,
  passed: 0,
  total: 0,
});

describe("public header", () => {
  it("shows the seven days a week covers", () => {
    expect(weekSpan("2026-12-14")).toBe("8–14 Dec");
    expect(weekSpan("2027-01-04")).toBe("29 Dec – 4 Jan");
  });

  it("counts closed weeks", () => {
    expect(doneText([week("2026-11-18"), week(null), week(null)])).toBe(
      "1 of 3 weeks done",
    );
    expect(doneText([week("2026-11-18"), week("2026-11-20")])).toBe(
      "All 2 weeks done",
    );
  });
});
