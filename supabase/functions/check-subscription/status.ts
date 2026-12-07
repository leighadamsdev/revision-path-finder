type SavedSubscription = {
  subscribed: boolean;
  complimentary: boolean;
  plan: string | null;
  current_period_end: string | null;
};

/** Payment setup must not revoke an administrator's complimentary grant. */
export function statusWithoutPayments(row: SavedSubscription | null) {
  return {
    subscribed: row?.subscribed ?? false,
    complimentary: row?.complimentary ?? false,
    plan: row?.plan ?? null,
    current_period_end: row?.current_period_end ?? null,
    payments_enabled: false,
  };
}