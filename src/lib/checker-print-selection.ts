/** Single-checker actions must never expand to the subject or whole library. */
export function checkerPrintSelection<T>(checker: T | undefined): T[] {
  return checker ? [checker] : [];
}