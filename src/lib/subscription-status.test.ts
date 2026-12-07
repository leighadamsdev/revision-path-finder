import { describe, expect, it } from "vitest";
import { statusWithoutPayments } from "../../supabase/functions/check-subscription/status";

describe("Premium without payment setup", () => {
  it("keeps complimentary Premium even without a paid subscription", () => {
    expect(statusWithoutPayments({ subscribed: false, complimentary: true, plan: "premium", current_period_end: null })).toEqual({
      subscribed: false, complimentary: true, plan: "premium", current_period_end: null, payments_enabled: false,
    });
  });

  it("does not give Premium to an account with no grant", () => {
    const result = statusWithoutPayments(null);
    expect(result.subscribed || result.complimentary).toBe(false);
  });
});