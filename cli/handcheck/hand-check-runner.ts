import type { FileStore } from '../../hooks/process/file-store'
import { HandCheck } from './hand-check'
import { JsonlExperimentLog } from './jsonl-experiment-log'
import { JsonlHandCheckLog } from './jsonl-hand-check-log'
import { SampleDrawer } from './sample-drawer'
import { SampleSetFile } from './sample-set-file'
import { SAMPLE_SIZE, type Candidate, type HandCheckResult, type SampleSet } from './hand-check-types'

const OUTPUTS_ARRAY = 'outputs file must be a JSON array of {id, text, predicted}'
const OUTPUTS_OBJECT = 'outputs file must be a JSON object of id to predicted'

export class HandCheckRunner {
  constructor(private readonly deps: { files: FileStore; pipelineDir: string; now: () => number }) {}

  /** writes a new 30-sample set for the detector from its outputs file */
  async draw(detector: string, outputsPath: string, outPath: string | null): Promise<{ path: string; count: number }> {
    const candidates = await this.readCandidates(outputsPath)
    const set = SampleSetFile.serialize(SampleDrawer.draw(detector, candidates, this.deps.now()))
    const path = outPath ?? this.defaultSetPath(detector)
    await this.deps.files.write(path, set)
    return { path, count: SAMPLE_SIZE }
  }

  /** scores the marked set, logs the result, and records an unmet experiment when it is low confidence */
  async run(detector: string, setPath: string | null, outputsPath: string | null): Promise<HandCheckResult> {
    const set = await this.readSet(setPath ?? this.defaultSetPath(detector))
    if (set.detector !== detector) throw new Error(`sample set is for ${set.detector}, not ${detector}`)
    const outputs = outputsPath === null ? null : await this.readOutputs(outputsPath)
    const result = new HandCheck().evaluate(detector, set.items, outputs, this.deps.now())
    await new JsonlHandCheckLog(this.deps.files, this.handChecksPath()).record(result)
    const experiments = new JsonlExperimentLog(this.deps.files, this.experimentsPath(), this.deps.now)
    const claim = `${detector}: precision >= 90% and Wilson lower >= 80% on 30 hand-checked samples`
    if (result.verdict === 'low_confidence') {
      const p = (result.precision * 100).toFixed(1)
      const w = (result.wilson_lower * 100).toFixed(1)
      await experiments.record({
        claim,
        hypothesis: `The rule for ${detector} finds what it says it finds`,
        status: 'unmet',
        failure_reason: `${result.correct} of 30 right: precision ${p}%, Wilson lower ${w}% (needs ${HandCheck.needed(SAMPLE_SIZE)} of 30)`,
        next_approach: `Tighten the rule or change what it counts, draw a new 30, hand-check again. Until then ${detector} shows low confidence.`,
      })
    } else {
      const earlier = (await experiments.list()).filter((row) => row.claim === claim).sort((a, b) => b.ts - a.ts)[0]
      if (earlier !== undefined && earlier.status === 'unmet') {
        await experiments.update(earlier.id, { status: 'resolved', next_approach: '' })
      }
    }
    return result
  }

  private async readCandidates(path: string): Promise<Candidate[]> {
    const parsed = await this.readJson(path, OUTPUTS_ARRAY)
    if (!Array.isArray(parsed)) throw new Error(OUTPUTS_ARRAY)
    return parsed.map((item: any) => {
      if (item === null || typeof item !== 'object' || typeof item.id !== 'string' || typeof item.text !== 'string' || typeof item.predicted !== 'string') {
        throw new Error(OUTPUTS_ARRAY)
      }
      return { id: item.id, text: item.text, predicted: item.predicted }
    })
  }

  private async readOutputs(path: string): Promise<Map<string, string>> {
    const parsed = await this.readJson(path, OUTPUTS_OBJECT)
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error(OUTPUTS_OBJECT)
    const map = new Map<string, string>()
    for (const [id, predicted] of Object.entries(parsed)) {
      if (typeof predicted !== 'string') throw new Error(OUTPUTS_OBJECT)
      map.set(id, predicted)
    }
    return map
  }

  private async readSet(path: string): Promise<SampleSet> {
    const text = await this.deps.files.read(path)
    if (text === null) throw new Error('no sample set: run draw first')
    return SampleSetFile.parse(text)
  }

  private async readJson(path: string, errorIfBad: string): Promise<any> {
    const text = await this.deps.files.read(path)
    if (text === null) throw new Error(`outputs file not found: ${path}`)
    try {
      return JSON.parse(text)
    } catch {
      throw new Error(errorIfBad)
    }
  }

  private defaultSetPath(detector: string): string {
    return `${this.deps.pipelineDir}/handcheck/${detector.replace(/:/g, '_')}.json`
  }

  private handChecksPath(): string {
    return `${this.deps.pipelineDir}/handchecks.jsonl`
  }

  private experimentsPath(): string {
    return `${this.deps.pipelineDir}/experiments.jsonl`
  }
}
