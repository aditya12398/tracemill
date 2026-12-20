import { expect, test } from 'bun:test'

import { ConfigError } from './config-error'
import { UrlPolicy } from './url-policy'

const GENERIC = 'the address must start with https:// (http:// is allowed only for localhost) and hold no password, query or spaces'
const HTTP_ONLY_LOCAL = 'http:// is allowed only for localhost; use https://'

test('accepts https and loopback http; text is normalised', () => {
  for (const u of ['https://api.example.com/v1', 'https://example.com:8443', 'http://localhost:11434/v1', 'http://127.0.0.1:1234/v1', 'http://[::1]:8080']) {
    expect(() => UrlPolicy.parse(u)).not.toThrow()
  }
  expect(UrlPolicy.parse('HTTPS://API.Example.com/v1/').text).toBe('https://api.example.com/v1')
  expect(UrlPolicy.parse('https://Example.com:8443/').text).toBe('https://example.com:8443')
  const p = UrlPolicy.parse('http://[::1]:8080')
  expect([p.scheme, p.host, p.port, p.path]).toEqual(['http', '[::1]', 8080, ''])
})

test('rejects hostile addresses with the stated messages', () => {
  const generic = ['file:///etc/passwd', 'javascript:alert(1)', 'data:text/html,x', 'ftp://x', '//host', 'http://localhost.evil.com@x', 'https://u:pw@host', 'https://host/?k=v', 'https://host/a b', 'https://host#f', 'https://host:0', 'https://host:70000', 'https://host/a\nb', `https://${'a'.repeat(5000)}`, '']
  for (const u of generic) expect(() => UrlPolicy.parse(u), u).toThrow(GENERIC)
  expect(() => UrlPolicy.parse('http://evil.example')).toThrow(HTTP_ONLY_LOCAL)
  expect(() => UrlPolicy.parse('http://localhost.evil.com')).toThrow(HTTP_ONLY_LOCAL)
  expect(() => UrlPolicy.parse('http://localhost', { httpsOnly: true })).toThrow(GENERIC)
  expect(() => UrlPolicy.parse('http://x', { httpsOnly: true })).toThrow(ConfigError)
  expect(() => UrlPolicy.parse('https://x.example', { httpsOnly: true })).not.toThrow()
})

test('isLoopback is exact', () => {
  for (const u of ['http://localhost', 'http://127.0.0.1', 'http://[::1]']) expect(UrlPolicy.isLoopback(UrlPolicy.parse(u))).toBe(true)
  for (const u of ['https://localhost.evil.com', 'https://127.0.0.1.evil.com', 'https://10.0.0.1']) expect(UrlPolicy.isLoopback(UrlPolicy.parse(u))).toBe(false)
})
