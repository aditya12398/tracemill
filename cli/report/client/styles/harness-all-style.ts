import { HARNESS_FIXES_STYLE } from './harness-fixes-style'
import { HARNESS_GAPS_STYLE } from './harness-gaps-style'
import { HARNESS_GROWTH_STYLE } from './harness-growth-style'
import { HARNESS_PROCESS_STYLE } from './harness-process-style'
import { HARNESS_STAGE_STYLE } from './harness-stage-style'
import { HARNESS_STYLE } from './harness-style'

/** Every Harness style, joined once. Each page agent fills its own file; this list is complete. */
export const HARNESS_ALL_STYLE = [HARNESS_STYLE, HARNESS_GROWTH_STYLE, HARNESS_STAGE_STYLE, HARNESS_FIXES_STYLE, HARNESS_GAPS_STYLE, HARNESS_PROCESS_STYLE].join('\n')
