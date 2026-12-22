import { expect, test } from 'claude-code/testing'

import { DEFAULT_CONFIG } from './config'
import type { ReadEvent } from './event'
import { PromptTagger } from './prompt-tagger'
import { TranscriptFixture } from './fixtures/transcript-fixture'
import { TranscriptReader } from './transcript-reader'

const at = (s: number) => new Date(Date.UTC(2026, 11, 15, 10, 0, s)).toISOString()
const base = Date.parse(at(0))
const usage = (output: number) => ({ input_tokens: 0, output_tokens: output, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 })

const reader = (over: { sidechain?: boolean; emitStart?: boolean } = {}) =>
  new TranscriptReader({
    sessionId: 's1',
    tagger: new PromptTagger(DEFAULT_CONFIG.tagger),
    actor: { kind: 'main' },
    intentMax: 200,
    emitStart: false,
    ...over,
  })

const run = (text: string, over: { sidechain?: boolean; emitStart?: boolean } = {}): ReadEvent[] => {
  const r = reader(over)
  return [...r.feed(text), ...r.flush()]
}

const ofType = (events: ReadEvent[], type: string) => events.filter((e) => e.event_type === type)

test('pytest failure: one tool_call with fail outcome, counts, intent and duration', () => {
  const text = new TranscriptFixture()
    .assistant({ msgId: 'm1', ts: at(0), text: 'Running the suite', tools: [{ id: 't1', name: 'Bash', input: { command: 'pytest -q' } }], usage: usage(5) })
    .toolResult({ id: 't1', ts: at(5), content: '3 failed, 136 passed' })
    .toString()
  const events = run(text)
  expect(events.length).toBe(1)
  const e = events[0]
  expect(e.event_type).toBe('tool_call')
  expect(e.id).toBe('s1:t1')
  expect(e.raw_tool).toBe('Bash')
  expect(e.command_head).toBe('pytest')
  expect(e.intent).toBe('Running the suite')
  expect(e.duration_ms).toBe(5000)
  expect(e.ts).toBe(base)
  expect(e.outcome).toEqual({ status: 'fail', tests_passed: 136, tests_failed: 3 })
})

test('tool error also emits a tool_error friction event', () => {
  const text = new TranscriptFixture()
    .assistant({ msgId: 'm1', ts: at(0), tools: [{ id: 't1', name: 'Bash', input: { command: 'pytest -q' } }] })
    .toolResult({ id: 't1', ts: at(1), content: 'boom', isError: true })
    .toString()
  const friction = ofType(run(text), 'friction')
  expect(friction.length).toBe(1)
  expect(friction[0].id).toBe('s1:t1:err')
  expect(friction[0].friction_kind).toBe('tool_error')
})

test('tokens are attached to the first event of a message only', () => {
  const text = new TranscriptFixture()
    .assistant({ msgId: 'm1', ts: at(0), tools: [{ id: 't1', name: 'Read', input: { file_path: '/a.ts' } }], usage: usage(100) })
    .assistant({ msgId: 'm1', ts: at(0), tools: [{ id: 't2', name: 'Read', input: { file_path: '/b.ts' } }], usage: usage(100) })
    .toolResult({ id: 't1', ts: at(1), content: 'a' })
    .toolResult({ id: 't2', ts: at(2), content: 'b' })
    .toString()
  const events = run(text)
  expect(events.length).toBe(2)
  expect(events[0].tokens.output).toBe(100)
  expect(events[1].tokens.output).toBe(0)
})

test('text-only message becomes model_turn carrying its tokens and model', () => {
  const text = new TranscriptFixture()
    .assistant({
      msgId: 'm2',
      ts: at(0),
      text: 'Done',
      model: 'claude-x',
      usage: { input_tokens: 10, output_tokens: 20, cache_read_input_tokens: 30, cache_creation_input_tokens: 40 },
    })
    .toString()
  const events = run(text)
  expect(events.length).toBe(1)
  expect(events[0].event_type).toBe('model_turn')
  expect(events[0].id).toBe('s1:m2')
  expect(events[0].intent).toBe('Done')
  expect(events[0].actor.model).toBe('claude-x')
  expect(events[0].tokens).toEqual({ input: 10, output: 20, cache_read: 30, cache_write: 40 })
})

test('token totals equal the sum of distinct message usages over 20 messages with repeated lines', () => {
  const f = new TranscriptFixture()
  for (let i = 0; i < 20; i++) {
    const u = { input_tokens: 1, output_tokens: i + 1, cache_read_input_tokens: 2, cache_creation_input_tokens: 3 }
    const ts = at(i)
    if (i % 2 === 0) {
      f.assistant({ msgId: `m${i}`, ts, text: 'x', usage: u })
      f.assistant({ msgId: `m${i}`, ts, text: 'y', usage: u })
    } else {
      f.assistant({ msgId: `m${i}`, ts, tools: [{ id: `t${i}`, name: 'Read', input: { file_path: `/f${i}.ts` } }], usage: u })
      f.toolResult({ id: `t${i}`, ts: at(i), content: 'ok' })
    }
    if (i === 6) f.assistant({ msgId: 'm5', ts: at(5), text: 'late copy', usage: { input_tokens: 1, output_tokens: 6, cache_read_input_tokens: 2, cache_creation_input_tokens: 3 } })
  }
  const events = run(f.toString())
  const sum = (k: 'input' | 'output' | 'cache_read' | 'cache_write') => events.reduce((acc, e) => acc + e.tokens[k], 0)
  expect(sum('input')).toBe(20)
  expect(sum('output')).toBe(210)
  expect(sum('cache_read')).toBe(40)
  expect(sum('cache_write')).toBe(60)
})

test('AskUserQuestion: tool_call plus one decision per question with choices', () => {
  const input = {
    questions: [
      { question: 'Which db?', header: 'DB', options: [{ label: 'Postgres', description: '' }, { label: 'SQLite', description: '' }], multiSelect: false },
      { question: 'Run tests?', header: 'T', options: [{ label: 'Yes', description: '' }, { label: 'No', description: '' }], multiSelect: false },
    ],
  }
  const text = new TranscriptFixture()
    .assistant({ msgId: 'm1', ts: at(0), tools: [{ id: 'q1', name: 'AskUserQuestion', input }] })
    .toolResult({ id: 'q1', ts: at(3), content: 'User has answered your questions: "Which db?"="Postgres", "Run tests?"="No".' })
    .toString()
  const events = run(text)
  expect(ofType(events, 'tool_call').length).toBe(1)
  const decisions = ofType(events, 'decision')
  expect(decisions.map((d) => d.id)).toEqual(['s1:q1:q0', 's1:q1:q1'])
  expect(decisions[0].intent).toBe('Which db?')
  expect(decisions[0].decision).toEqual({ question: 'Which db?', options: ['Postgres', 'SQLite'], choice: 'Postgres' })
  expect(decisions[1].decision?.choice).toBe('No')
})

test('AskUserQuestion free-text answer is the choice', () => {
  const input = { questions: [{ question: 'Which db?', header: 'DB', options: [{ label: 'Postgres', description: '' }], multiSelect: false }] }
  const text = new TranscriptFixture()
    .assistant({ msgId: 'm1', ts: at(0), tools: [{ id: 'q1', name: 'AskUserQuestion', input }] })
    .toolResult({ id: 'q1', ts: at(1), content: 'Mongo please' })
    .toString()
  expect(ofType(run(text), 'decision')[0].decision?.choice).toBe('Mongo please')
})

test('prompts: approval tagged, meta and system-reminder skipped, sidechain skips all', () => {
  const f = new TranscriptFixture()
    .prompt(at(0), 'yes go')
    .raw({ type: 'user', isMeta: true, uuid: 'meta1', timestamp: at(1), message: { role: 'user', content: 'meta' } })
    .prompt(at(2), '<system-reminder>hidden</system-reminder>')
  const prompts = ofType(run(f.toString()), 'user_prompt')
  expect(prompts.length).toBe(1)
  expect(prompts[0].prompt_tag).toBe('approval')
  expect(prompts[0].intent).toBe('yes go')
  expect(ofType(run(f.toString(), { sidechain: true }), 'user_prompt').length).toBe(0)
})

test('tool_result user lines are not prompts', () => {
  const text = new TranscriptFixture()
    .assistant({ msgId: 'm1', ts: at(0), tools: [{ id: 't1', name: 'Read', input: { file_path: '/a.ts' } }] })
    .toolResult({ id: 't1', ts: at(1), content: 'x' })
    .toString()
  expect(ofType(run(text), 'user_prompt').length).toBe(0)
})

test('compact_boundary is compaction and a derived-from via clear is restart', () => {
  const text = new TranscriptFixture()
    .compact(at(0), 'auto')
    .raw({ type: 'derived-from', timestamp: at(1), sessions: [{ type: 'claude_code_session', id: 'abc', via: 'clear' }] })
    .toString()
  const loss = ofType(run(text), 'context_loss')
  expect(loss.map((e) => e.context_loss_kind)).toEqual(['compaction', 'restart'])
  expect(loss[0].intent).toBe('compaction (auto)')
})

test('a real derived-from line has no timestamp: restart is stamped by the next timed line, once', () => {
  const d = { type: 'derived-from', v: 1, sessionId: 's', sessions: [{ type: 'claude_code_session', id: 'x', via: 'clear' }] }
  const text = new TranscriptFixture().raw(d).prompt(at(5), 'hello').raw(d).prompt(at(9), 'again').toString()
  const loss = ofType(run(text), 'context_loss')
  expect(loss.length).toBe(1)
  expect(loss[0].context_loss_kind).toBe('restart')
  expect(loss[0].ts).toBe(Date.parse(at(5)))
})

test('Agent tool_use becomes agent_spawn with agent id and task', () => {
  const text = new TranscriptFixture()
    .assistant({ msgId: 'm1', ts: at(0), tools: [{ id: 'a1', name: 'Agent', input: { subagent_type: 'Explore', description: 'find files' } }] })
    .toolResult({ id: 'a1', ts: at(9), content: 'Finished.\n\nagentId: a06cc2ba564f87016' })
    .toString()
  const events = run(text)
  expect(ofType(events, 'tool_call').length).toBe(0)
  const spawn = ofType(events, 'agent_spawn')
  expect(spawn.length).toBe(1)
  expect(spawn[0].id).toBe('s1:a1')
  expect(spawn[0].agent_id).toBe('a06cc2ba564f87016')
  expect(spawn[0].agent_task).toBe('find files')
  expect(spawn[0].actor.agent_type).toBe('Explore')
})

test('git commit result emits a commit event with the sha', () => {
  const text = new TranscriptFixture()
    .assistant({ msgId: 'm1', ts: at(0), tools: [{ id: 'b1', name: 'Bash', input: { command: 'git commit -m "msg"' } }] })
    .toolResult({ id: 'b1', ts: at(1), content: '[main fa70b88] msg\n 1 file changed' })
    .toString()
  const commits = ofType(run(text), 'commit')
  expect(commits.length).toBe(1)
  expect(commits[0].commit_sha).toBe('fa70b88')
  expect(commits[0].id).toBe('s1:b1:commit')
})

test('Write to HANDOFF.md emits tool_call and handoff context_loss', () => {
  const text = new TranscriptFixture()
    .assistant({ msgId: 'm1', ts: at(0), tools: [{ id: 'w1', name: 'Write', input: { file_path: '/x/HANDOFF.md', content: 'c' } }] })
    .toolResult({ id: 'w1', ts: at(1), content: 'ok' })
    .toString()
  const events = run(text)
  expect(ofType(events, 'tool_call').length).toBe(1)
  const handoff = ofType(events, 'context_loss')
  expect(handoff.length).toBe(1)
  expect(handoff[0].id).toBe('s1:w1:handoff')
  expect(handoff[0].context_loss_kind).toBe('handoff')
})

test('failed Edit then the same Edit emits a retry friction', () => {
  const input = { file_path: '/a.ts', old_string: 'a', new_string: 'b' }
  const text = new TranscriptFixture()
    .assistant({ msgId: 'm1', ts: at(0), tools: [{ id: 'e1', name: 'Edit', input }] })
    .toolResult({ id: 'e1', ts: at(1), content: 'String not found', isError: true })
    .assistant({ msgId: 'm2', ts: at(2), tools: [{ id: 'e2', name: 'Edit', input }] })
    .toolResult({ id: 'e2', ts: at(3), content: 'ok' })
    .toString()
  const retry = ofType(run(text), 'friction').filter((e) => e.friction_kind === 'retry')
  expect(retry.length).toBe(1)
  expect(retry[0].id).toBe('s1:e2:retry')
})

test('session_start is emitted once; suppressed by emitStart false', () => {
  const text = new TranscriptFixture().prompt(at(0), 'hello').prompt(at(1), 'again').toString()
  const starts = ofType(run(text, { emitStart: true }), 'session_start')
  expect(starts.length).toBe(1)
  expect(starts[0].id).toBe('s1:start')
  expect(ofType(run(text), 'session_start').length).toBe(0)
})

test('empty input yields no events', () => {
  expect(run('').length).toBe(0)
})

test('unknown type is ignored without a warning', () => {
  const r = reader()
  expect(r.feed('{"type":"zork"}\n').length).toBe(0)
  expect(r.warnings.length).toBe(0)
})

test('malformed assistant line warns once per reader', () => {
  const r = reader()
  r.feed('{"type":"assistant"}\n{"type":"assistant"}\n')
  r.flush()
  expect(r.warnings).toEqual(['bad shape: assistant'])
})

test('a half line completed in the next feed gives the same events as one feed', () => {
  const text = new TranscriptFixture()
    .assistant({ msgId: 'm1', ts: at(0), text: 'Go', tools: [{ id: 't1', name: 'Bash', input: { command: 'pytest' } }], usage: usage(7) })
    .toolResult({ id: 't1', ts: at(2), content: '1 passed' })
    .toString()
  const cut = Math.floor(text.length / 2)
  const split = reader()
  const parts = [...split.feed(text.slice(0, cut)), ...split.feed(text.slice(cut)), ...split.flush()]
  expect(JSON.stringify(parts)).toBe(JSON.stringify(run(text)))
})

test('a 10 KB secret-looking tool result never appears in any event', () => {
  const secret = 'sk-SECRETVALUE'.repeat(800)
  const text = new TranscriptFixture()
    .assistant({ msgId: 'm1', ts: at(0), tools: [{ id: 'r1', name: 'Read', input: { file_path: '/a.ts' } }] })
    .toolResult({ id: 'r1', ts: at(1), content: secret })
    .toString()
  expect(JSON.stringify(run(text))).not.toContain('SECRETVALUE')
})

test('a shell command that writes a file by heredoc or redirect lists its path, never its content', () => {
  const text = new TranscriptFixture()
    .assistant({ msgId: 'p1', ts: at(0), tools: [{ id: 'b1', name: 'Bash', input: { command: "cd /w/app/web && cat > src/panels/Thing.test.tsx <<'EOF'\nconst secret = 'hunter2'\nEOF\nnpm test -- src/x.ts" } }] })
    .toolResult({ id: 'b1', ts: at(1), content: 'ok' })
    .toString()
  const call = run(text).find((e) => e.event_type === 'tool_call')!
  expect(call.file_paths).toEqual(['src/panels/Thing.test.tsx', 'src/x.ts'])
  expect(JSON.stringify(call)).not.toContain('hunter2')
})

test('a slash command is a prompt that records its name, and a Skill call records the skill', () => {
  const text = new TranscriptFixture()
    .prompt(at(0), '<command-message>code-review</command-message>\n<command-name>/code-review</command-name>')
    .assistant({ msgId: 'm1', ts: at(1), tools: [{ id: 't1', name: 'Skill', input: { skill: 'superpowers:brainstorming' } }] })
    .toolResult({ id: 't1', ts: at(2), content: 'ok' })
    .prompt(at(3), '<local-command-stdout>done</local-command-stdout>')
    .toString()
  const events = run(text)
  const prompts = ofType(events, 'user_prompt')
  expect(prompts.length).toBe(1)
  expect(prompts[0].raw_tool).toBe('Command')
  expect(prompts[0].command_head).toBe('code-review')
  expect(prompts[0].intent).toBe('/code-review')
  expect(events.find((e) => e.raw_tool === 'Skill')?.command_head).toBe('superpowers:brainstorming')
})

test('a commit inside a chained command (git add && git commit) emits a commit event', () => {
  const text = new TranscriptFixture()
    .assistant({ msgId: 'm1', ts: at(0), tools: [{ id: 'b1', name: 'Bash', input: { command: 'cd repo && git add -A && git commit -qm "msg"' } }] })
    .toolResult({ id: 'b1', ts: at(1), content: '[fix/beta2 2bd1b9a] msg\n 3 files changed' })
    .toString()
  const commits = ofType(run(text), 'commit')
  expect(commits.map((c) => c.commit_sha)).toEqual(['2bd1b9a'])
})

test('git add alone, with a commit-looking word in a message, is not a commit', () => {
  const text = new TranscriptFixture()
    .assistant({ msgId: 'm1', ts: at(0), tools: [{ id: 'b1', name: 'Bash', input: { command: 'git add notes-about-commit.md' } }] })
    .toolResult({ id: 'b1', ts: at(1), content: '' })
    .toString()
  expect(ofType(run(text), 'commit').length).toBe(0)
})

test('a quiet commit emits a commit event, and a refused one does not', () => {
  const text = new TranscriptFixture()
    .assistant({ msgId: 'm1', ts: at(0), tools: [{ id: 'b1', name: 'Bash', input: { command: 'git add -A && git commit -qm "msg"' } }] })
    .toolResult({ id: 'b1', ts: at(1), content: '' })
    .assistant({ msgId: 'm2', ts: at(2), tools: [{ id: 'b2', name: 'Bash', input: { command: 'git commit -qm "msg"; true' } }] })
    .toolResult({ id: 'b2', ts: at(3), content: 'nothing to commit, working tree clean' })
    .toString()
  const commits = ofType(run(text), 'commit')
  expect(commits.map((c) => [c.id, c.commit_sha])).toEqual([['s1:b1:commit', '']])
})
