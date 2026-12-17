import { StageName } from './stage-name'

/** A user's own stage file, such as a plan with a `Phase:` line. */
export class TrackerFile {
  /** The text after `prefix` on the last line that starts with it, or ''. */
  static stageIn(text: string, prefix: string): string {
    const line = text.split('\n').map((l) => l.trim()).filter((l) => l.startsWith(prefix)).at(-1)
    return StageName.clean(line?.slice(prefix.length))
  }
}
