import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

// Run against a fresh CLI test-account session, never an existing customer's account.
const sessionPath = process.env["PREMIUM_TEST_SESSION"];
it.skipIf(!sessionPath)("new accounts receive complimentary Premium at signup", async () => {
  const stored = JSON.parse(readFileSync(sessionPath!, "utf8"));
  const session = stored.session ?? stored;
  const url = process.env["SUPABASE_URL"];
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
  expect(url).toBeTruthy();
  expect(key).toBeTruthy();
  const response = await fetch(`${url}/rest/v1/subscribers?user_id=eq.${session.user.id}&select=complimentary,current_period_end`, {
    headers: { apikey: key!, Authorization: `Bearer ${session.access_token}` },
  });
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual([{ complimentary: true, current_period_end: null }]);
});