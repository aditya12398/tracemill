import type { JudgeSettings } from '../../hooks/process/settings/judge-settings'
import { UrlPolicy } from '../../hooks/process/settings/url-policy'

export type Vendor = 'anthropic' | 'google' | 'openai' | 'microsoft'
export type SendReason = 'local' | 'same-vendor' | 'consent' | 'needs-consent' | 'off'
export interface SendDecision { send: boolean; reason: SendReason }

/**
 * Whether one recorded step may go to the chosen judge. A step leaves this machine only when the judge is local,
 * when the judge belongs to the company whose agent recorded the step (that company already holds it), or when the
 * user saved a yes for this exact judge (and, for an address, this exact address). Anything else is held back.
 */
export class SendPolicy {
  private static readonly HARNESS: Record<string, Vendor> = {
    'claude-code': 'anthropic',
    agy: 'google',
    antigravity: 'google',
    'gemini-cli': 'google',
    codex: 'openai',
    copilot: 'microsoft',
  }

  /** jev is not here: its company records no agent's steps, so every step needs the user's yes */
  private static readonly JUDGE: Partial<Record<string, Vendor>> = { claude: 'anthropic', agy: 'google' }

  static harnessVendor(harness: string): Vendor | null {
    return SendPolicy.HARNESS[harness] ?? null
  }

  static judgeVendor(kind: string | null): Vendor | null {
    return kind === null ? null : SendPolicy.JUDGE[kind] ?? null
  }

  static decide(harness: string, s: JudgeSettings): SendDecision {
    if (s.kind === null || s.kind === 'off') return { send: false, reason: 'off' }
    if (s.kind === 'local' || SendPolicy.onThisMachine(s)) return { send: true, reason: 'local' }
    const judge = SendPolicy.judgeVendor(s.kind)
    if (judge !== null && judge === SendPolicy.harnessVendor(harness)) return { send: true, reason: 'same-vendor' }
    return SendPolicy.consented(s) ? { send: true, reason: 'consent' } : { send: false, reason: 'needs-consent' }
  }

  /** an endpoint or hosted address that points at this machine */
  static onThisMachine(s: JudgeSettings): boolean {
    if ((s.kind !== 'endpoint' && s.kind !== 'hosted') || s.url === null) return false
    try {
      return UrlPolicy.isLoopback(UrlPolicy.parse(s.url))
    } catch {
      return false
    }
  }

  /** a yes saved for this judge kind; for an address, for this address */
  static consented(s: JudgeSettings): boolean {
    if (s.kind === null || s.sendConsent !== s.kind) return false
    if (s.kind === 'hosted' || s.kind === 'endpoint') return s.url !== null && s.sendConsentUrl === s.url
    return true
  }
}
