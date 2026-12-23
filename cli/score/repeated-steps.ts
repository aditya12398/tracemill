const SEP = '\u001f'

/** The one rule for a repeated step: a tool call identical to the previous tool call of its task, and not failed. Feed calls task by task, in time order. */
export class RepeatedSteps {
  private task = ''
  private last = ''

  /** `files`: the call's paths, sorted and joined with U+001F */
  static signature(tool: string, head: string, sub: string, files: string): string {
    return [tool, head, sub, files].join(SEP)
  }

  next(task: string, signature: string, failed: boolean): boolean {
    const repeated = task === this.task && signature === this.last && !failed
    this.task = task
    this.last = signature
    return repeated
  }
}
