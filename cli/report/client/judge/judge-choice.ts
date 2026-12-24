/** One judge a person can turn on, as the list on the Judge page shows it. */
export interface JudgeChoice {
  /** the kind the config and the report name it by */
  id: 'claude' | 'agy' | 'local' | 'jev' | 'hosted' | 'endpoint'
  name: string
  /** on whose account or machine it runs */
  runsOn: string
  commands: string[]
  /** where steps and tasks go, and the rough cost */
  detail: string
  /** the harness ids whose sessions it is suggested for */
  suits: string[]
}

/** What sends data off this machine is a terminal command that carries the yes; each command runs as it stands, but for the address only you know. */
export const JUDGE_CHOICES: readonly JudgeChoice[] = [
  {
    id: 'claude', name: 'Claude Haiku', runsOn: 'your Claude plan', suits: ['claude-code'],
    commands: ['/tracemill judge claude'],
    detail: 'Sends steps and tasks to Anthropic. About 1,200 tokens a step, at most 100,000 a report.',
  },
  {
    id: 'agy', name: 'Gemini Hydrogen', runsOn: 'your agy account', suits: ['agy', 'antigravity'],
    commands: ['npx tracemill@beta config judge agy --confirm-send-data'],
    detail: 'Run it in a terminal. Sends steps and tasks to Google, through your own agy. At most 100,000 tokens a report.',
  },
  {
    id: 'local', name: 'Local model', runsOn: 'this machine, nothing is sent', suits: [],
    commands: ['/tracemill judge local'],
    detail: 'Selene Mini 8B or Flow Judge 3.8B, in Ollama or LM Studio. Free, but slower.',
  },
  {
    id: 'jev', name: 'Jev', runsOn: 'decision API, your key', suits: [],
    commands: ['npx tracemill@beta config judge jev --confirm-send-data'],
    detail: "Run it in a terminal, with your key in TYPESAFE_API_KEY. Sends steps and tasks to TypeSafe, at TypeSafe's price.",
  },
  {
    id: 'hosted', name: 'Gemini Flash or DeepSeek', runsOn: 'hosted API, your key', suits: [],
    commands: ['npx tracemill@beta config judge gemini --confirm-send-data', 'npx tracemill@beta config judge deepseek --confirm-send-data'],
    detail: "Run one in a terminal, with your key in GEMINI_API_KEY or DEEPSEEK_API_KEY. Sends steps and tasks to Google or DeepSeek, at the vendor's price.",
  },
  {
    id: 'endpoint', name: 'Your own address', runsOn: 'any compatible service', suits: [],
    commands: ['npx tracemill@beta config judge endpoint <address> --model <model> --confirm-send-data'],
    detail: 'Run it in a terminal, with the address and model of your service in place of <address> and <model>. If it needs a key, add --key-env and the variable that holds it. Steps and tasks go there; the cost is what that service asks.',
  },
]
