/** What a judge is shown, in plain words. One wording for the first-use question, the config notices and the reports, so no notice names less than is sent. */
export class JudgeSentData {
  static readonly STEPS = 'for up to 8 recent steps of each task, the stage, the tool, the first words of the command, up to 10 file paths and the result'
  static readonly TASKS = 'for each finished task as a whole, its last steps (at most 8: tool, first words of the command, up to 10 file paths, result), the result of its last test run and whether a commit was made'
  static readonly BOTH = 'with both, the first 80 characters of your request (the project name when no request was recorded), the type of the task, and how many steps it has and how many failed'
  static readonly LIMITS = 'Each text is cut to 200 characters with secrets replaced. No file contents and no logs.'

  /** a full sentence or two, starting with a capital */
  static text(): string {
    const { STEPS, TASKS, BOTH, LIMITS } = JudgeSentData
    return `F${STEPS.slice(1)}; ${TASKS}; and ${BOTH}. ${LIMITS}`
  }
}
