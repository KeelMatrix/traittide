/** Round the display only. Durations and objective windows are stored as whole ticks. */
export function secondsText(ticks: number, stepSeconds: number): string {
  return Number((ticks * stepSeconds).toFixed(3)).toString();
}
