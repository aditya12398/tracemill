import type { JudgeSample } from './judge-sample'

export interface JudgeSampleStore {
  /** oldest first; [] when the file is missing */
  load(): Promise<JudgeSample[]>
  /** throws when 30 are stored or the id is already stored */
  add(sample: JudgeSample): Promise<void>
  clear(): Promise<void>
}
