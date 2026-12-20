import type { FixContext } from './fix-context'
import type { FixOption } from './fix-option'

export interface FixCatalogue {
  options(modeId: string, ctx: FixContext): FixOption[]
}
