import { describe, expect, it } from "vitest";
import { hasCheckerWork } from "./checker-work";

describe("checker exit protection", () => {
  const blank = { subject: "", topic: "", date: "", rows: [{ component: "", recall: "• ", gaps: "• " }] };
  it("does not ask to save an untouched blank sheet", () => {
    expect(hasCheckerWork(blank)).toBe(false);
  });
  it("asks to save when a subject, topic or date is entered", () => {
    for (const field of ["subject", "topic", "date"] as const) {
      expect(hasCheckerWork({ ...blank, [field]: "History" })).toBe(true);
    }
  });
  it("protects components, recall and gaps, including recall without a title", () => {
    for (const field of ["component", "recall", "gaps"] as const) {
      expect(hasCheckerWork({ ...blank, rows: [{ component: "", recall: "• ", gaps: "• ", [field]: "An entered point" }] })).toBe(true);
    }
  });
});