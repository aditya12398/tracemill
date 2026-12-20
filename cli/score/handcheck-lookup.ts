/** synchronous view of the hand-check results; a detector never checked is false */
export interface HandcheckLookup {
  passed(detector: string): boolean
}
