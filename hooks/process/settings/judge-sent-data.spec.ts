import { expect, test } from 'bun:test'

import { ConfigKeys } from './config-keys'
import { JudgeSentData } from './judge-sent-data'

/** every kind of data a judge is shown, about a step and about a whole task */
const FACTS = ['8 recent steps', 'stage', 'tool', 'first words of the command', '10 file paths', 'result', 'finished task as a whole', 'last test run', 'whether a commit was made', 'first 80 characters of your request', 'type of the task', 'how many steps', 'how many failed', '200 characters']
const notice = (key: string, args: string[], options = {}): string => {
  const p = ConfigKeys.plan(key, args, options)
  return p.send === null ? p.summary : p.send.what
}

test('every notice about a judge names every kind of data it is shown', () => {
  const all: Record<string, string> = {
    text: JudgeSentData.text(),
    claude: notice('judge', ['claude']),
    agy: notice('judge', ['agy']),
    gemini: notice('judge', ['gemini']),
    deepseek: notice('judge', ['deepseek']),
    jev: notice('judge', ['jev']),
    hosted: notice('judge', ['hosted', 'https://x.example/v1'], { keyEnv: 'A_KEY' }),
    endpoint: notice('judge', ['endpoint', 'https://x.example/v1']),
    url: notice('judge.url', ['https://x.example/v1']),
    allowClaude: notice('judge.allow', ['claude']),
    allowAgy: notice('judge.allow', ['agy']),
  }
  for (const [name, text] of Object.entries(all)) for (const fact of FACTS) expect({ name, fact, said: text.includes(fact) }).toEqual({ name, fact, said: true })
})

test('a judge that reads the work of every agent says so', () => {
  for (const args of [['agy'], ['gemini'], ['jev'], ['endpoint', 'https://x.example/v1']]) expect(notice('judge', args)).toContain('Of every coding agent you record')
})

test('turning Claude on says where the data goes and how to stop', () => {
  const text = notice('judge', ['claude'])
  expect(text).toContain('Anthropic')
  expect(text).toContain('config judge off')
})
