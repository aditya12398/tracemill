/** Wording for a fix that was built and tested in rounds. */
export const HARNESS_FIXES_WORDS = {
  gained: (title: string, before: number, after: number, range: 'inside' | 'outside' | null): string =>
    `${title}: unseen tasks finished went from ${before}% to ${after}%${range ? `, ${range} the predicted range` : ''}.`,
  removed: (title: string, round: number | null, note: string): string =>
    `${title} was removed in round ${round ?? '?'}${note ? `: ${note}` : '.'}`,
  notMeasuredHeadline: (title: string): string => `${title}: not measured on unseen tasks yet.`,
  predicted: (p: string): string => `Predicted: ${p}`,
}
