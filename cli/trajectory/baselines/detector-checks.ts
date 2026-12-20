export type Detector = 'correction' | 'loop' | 'rework'

/** which detectors passed their hand-check (H-10) */
export interface DetectorChecks { passed(detector: Detector): boolean }

/** until task 08 supplies the hand-check results, no detector counts as passed */
export class NoDetectorChecks implements DetectorChecks {
  passed(_detector: Detector): boolean {
    return false
  }
}
