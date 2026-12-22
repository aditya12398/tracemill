/** Plain words for internal step records and outcomes, so a reader never sees model_turn, stage_move or unknown. */
export class StepWords {
  private static readonly TOOLS: Record<string, string> = {
    model_turn: 'Agent reply',
    user_turn: 'You wrote',
    stage_move: 'Moved to another stage',
    compaction: 'Context compacted',
    handoff: 'Handed to a helper',
  }

  static tool(name: string): string {
    return StepWords.TOOLS[name] ?? name
  }

  static outcome(status: string): string {
    if (status === 'ok') return 'passed'
    if (status === 'fail') return 'failed'
    return 'no result'
  }
}
