import { expect, test } from 'claude-code/testing'

import { ConfigLoader, DEFAULT_CONFIG } from './config'

test('viewer defaults: builds itself, does not open a browser', () => {
  expect(DEFAULT_CONFIG.viewer).toEqual({ autoBuild: true, openOnStart: false })
})

test('a user can switch autoBuild off and openOnStart on', () => {
  expect(ConfigLoader.merge({ viewer: { autoBuild: false, openOnStart: true } }).viewer).toEqual({ autoBuild: false, openOnStart: true })
})

test('a wrong type falls back to the default', () => {
  expect(ConfigLoader.merge({ viewer: { autoBuild: 'no', openOnStart: 1 } }).viewer).toEqual({ autoBuild: true, openOnStart: false })
  expect(ConfigLoader.merge({ viewer: 5 }).viewer).toEqual({ autoBuild: true, openOnStart: false })
})
