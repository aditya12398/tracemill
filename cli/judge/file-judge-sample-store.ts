import type { FileStore } from '../../hooks/process/file-store'
import type { JudgeStep, JudgeVerdict } from './judge-adapter'
import type { JudgeSample } from './judge-sample'
import { SAMPLE_TARGET } from './judge-sample'
import type { JudgeSampleStore } from './judge-sample-store'
import { JudgeText } from './judge-text'

const MAX = 200
const MAX_FILES = 10

/** the 30 marked steps in one 0600 file; whatever is read back is rebuilt field by field and cleaned */
export class FileJudgeSampleStore implements JudgeSampleStore {
  constructor(private readonly files: FileStore, private readonly path: string) {}

  async load(): Promise<JudgeSample[]> {
    const text = await this.files.read(this.path)
    if (text === null) return []
    let raw: unknown
    try {
      raw = JSON.parse(text)
    } catch {
      throw FileJudgeSampleStore.invalid('it is not JSON')
    }
    if (!FileJudgeSampleStore.isObject(raw)) throw FileJudgeSampleStore.invalid('it is not an object')
    if (raw.version !== 1) throw FileJudgeSampleStore.invalid('its version is not 1')
    const list = raw.samples
    if (!Array.isArray(list)) throw FileJudgeSampleStore.invalid('samples is not a list')
    if (list.length > SAMPLE_TARGET) throw FileJudgeSampleStore.invalid(`more than ${SAMPLE_TARGET} samples`)
    const out: JudgeSample[] = []
    const seen = new Set<string>()
    for (const item of list) {
      const s = FileJudgeSampleStore.build(item)
      if (seen.has(s.id)) throw FileJudgeSampleStore.invalid(`duplicate id ${s.id}`)
      seen.add(s.id)
      out.push(s)
    }
    return out
  }

  async add(sample: JudgeSample): Promise<void> {
    const all = await this.load()
    if (all.length >= SAMPLE_TARGET) throw new Error('30 steps are already marked')
    if (all.some((s) => s.id === sample.id)) throw new Error('that step is already marked')
    await this.save([...all, sample])
  }

  async clear(): Promise<void> {
    await this.save([])
  }

  private async save(samples: JudgeSample[]): Promise<void> {
    const text = JSON.stringify({ version: 1, samples }, null, 2) + '\n'
    const temp = `${this.path}.tmp-${crypto.randomUUID().replace(/-/g, '').slice(0, 6)}`
    try {
      await this.files.write(temp, text)
      await this.files.rename(temp, this.path)
    } catch (e) {
      try { await this.files.remove(temp) } catch { /* nothing to remove */ }
      throw e
    }
  }

  private static build(item: unknown): JudgeSample {
    if (!FileJudgeSampleStore.isObject(item)) throw FileJudgeSampleStore.invalid('a sample is not an object')
    const str = (o: Record<string, unknown>, k: string): string => {
      const v = o[k]
      if (typeof v !== 'string') throw FileJudgeSampleStore.invalid(`a sample has no text field ${k}`)
      return JudgeText.clean(v, MAX)
    }
    const expected = item.expected
    if (expected !== 'yes' && expected !== 'no' && expected !== 'unsure') throw FileJudgeSampleStore.invalid('a mark is not yes, no or unsure')
    const m = item.marked_at
    if (typeof m !== 'number' || !Number.isFinite(m)) throw FileJudgeSampleStore.invalid('a sample has no marked_at number')
    const st = item.step
    if (!FileJudgeSampleStore.isObject(st)) throw FileJudgeSampleStore.invalid('a sample has no step')
    const outcome = st.outcome
    if (outcome !== 'ok' && outcome !== 'fail' && outcome !== 'unknown') throw FileJudgeSampleStore.invalid('a step outcome is not ok, fail or unknown')
    if (!Array.isArray(st.files) || st.files.some((f) => typeof f !== 'string')) throw FileJudgeSampleStore.invalid('a step has no list of files')
    const step: JudgeStep = {
      id: str(st, 'id'), stage: str(st, 'stage'), tool: str(st, 'tool'), cmd_head: str(st, 'cmd_head'), cmd_sub: str(st, 'cmd_sub'),
      outcome, files: (st.files as string[]).slice(0, MAX_FILES).map((f) => JudgeText.clean(f, MAX)),
    }
    return {
      id: str(item, 'id'), project: str(item, 'project'), prompt_head: str(item, 'prompt_head'), stage: str(item, 'stage'), goal: str(item, 'goal'),
      step, expected: expected as JudgeVerdict, marked_at: m,
    }
  }

  private static isObject(v: unknown): v is Record<string, unknown> {
    return typeof v === 'object' && v !== null && !Array.isArray(v)
  }

  private static invalid(what: string): Error {
    return new Error(`judge-samples.json is not valid: ${what}. Fix or delete it; nothing was changed.`)
  }
}
