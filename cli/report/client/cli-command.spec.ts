import { describe, expect, test } from 'bun:test'
import { CliCommand } from './cli-command'

describe('CliCommand', () => {
  test('every terminal command runs through the installed program by npx', () => {
    expect(CliCommand.of('guards demo-shop')).toBe('npx tracemill@beta guards demo-shop')
  })

  test('a known project replaces the placeholder', () => {
    expect(CliCommand.project('gaps', 'demo-shop')).toBe('npx tracemill@beta gaps demo-shop')
    expect(CliCommand.project('gaps', '')).toBe('npx tracemill@beta gaps <project>')
  })

  test('a written command that starts with tracemill gets the same prefix, once', () => {
    expect(CliCommand.of('tracemill config judge.budgetTokens 0')).toBe('npx tracemill@beta config judge.budgetTokens 0')
    expect(CliCommand.of('npx tracemill@beta doctor')).toBe('npx tracemill@beta doctor')
  })

  test('inside a sentence, tracemill commands get the prefix and slash commands stay', () => {
    expect(CliCommand.inText('Run tracemill doctor, or /tracemill judge claude.')).toBe('Run npx tracemill@beta doctor, or /tracemill judge claude.')
    expect(CliCommand.inText('Run npx tracemill@beta doctor.')).toBe('Run npx tracemill@beta doctor.')
  })
})
