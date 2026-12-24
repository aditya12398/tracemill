/** Default fast judge models per harness / hosted provider so users get Haiku-equivalent speed with one command. */
export interface HostedJudgePreset {
  url: string
  defaultKeyEnv: string
  defaultModel: string
  label: string
}

/** TypeSafe's Jev has its own way of asking and one fixed address. The model is pinned, so its answers stay comparable. */
export const JEV_JUDGE: HostedJudgePreset = {
  url: 'https://api.typesafe.ai/v1/systemone',
  defaultKeyEnv: 'TYPESAFE_API_KEY',
  defaultModel: 'jev-1.14.0',
  label: 'Jev',
}

export const AGY_DEFAULT_MODEL = 'gemini-4-hydrogen-low'

export const HOSTED_JUDGE_PRESETS: Record<'gemini' | 'deepseek', HostedJudgePreset> = {
  gemini: {
    url: 'https://generativelanguage.googleapis.com/v1beta/openai',
    defaultKeyEnv: 'GEMINI_API_KEY',
    defaultModel: 'gemini-2.5-flash',
    label: 'Gemini Flash',
  },
  deepseek: {
    url: 'https://api.deepseek.com/v1',
    defaultKeyEnv: 'DEEPSEEK_API_KEY',
    defaultModel: 'deepseek-chat',
    label: 'DeepSeek',
  },
}
