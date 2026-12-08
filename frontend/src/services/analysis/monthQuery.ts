/** «?month=2026-11» for the endpoints of «Anàlisi»; empty when no month is fixed, so the backend answers the current one. */
export function monthQuery(month?: string): string {
  return month === undefined ? '' : `?${new URLSearchParams({ month })}`
}
