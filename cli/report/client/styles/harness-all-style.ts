import { HARNESS_STYLE } from './harness-style'

/** Every Harness style, joined once. Page agents add their own style here, not in report-style.ts. */
export const HARNESS_ALL_STYLE = [HARNESS_STYLE].join('\n')
