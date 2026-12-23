/**
 * The three kinds of time the report shows, each with one plain name and one short definition.
 * A figure names which one it is wherever two could be confused.
 */
export class TimeWords {
  /** wall clock from a prompt to the next prompt: pauses with nothing logged are in it */
  static readonly TASK_TIME = 'task time'
  static readonly TASK_TIME_DEF = 'Task time runs from your prompt to the next one, pauses included.'
  /** every logged step's own time added up, your waiting included, pauses with nothing logged left out */
  static readonly LOGGED_TIME = 'logged time'
  static readonly LOGGED_TIME_DEF = 'Logged time adds up every step\'s own time, waiting for you included; pauses with nothing logged are left out.'
  /** logged time without waiting for your prompt or your answer */
  static readonly STEP_TIME = "the agent's step time"
  static readonly STEP_TIME_DEF = "The agent's step time is logged time without waiting for your prompt or your answer."
  /** task time with long pauses cut, for comparing two stretches of work (thresholds.idleMs, 10 minutes by default) */
  static readonly TASK_TIME_NO_PAUSES = 'task time, long pauses left out'
  static readonly TASK_TIME_NO_PAUSES_DEF = 'Task time with every pause over 10 minutes left out.'
}
