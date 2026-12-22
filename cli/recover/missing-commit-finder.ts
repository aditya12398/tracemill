import { CommitMatch } from '../../hooks/process/commit-match'
import type { ProcessEvent, ReadEvent } from '../../hooks/process/event'

export interface MissingCommit { caseName: string; sessionId: string; event: ReadEvent }

const MIN_SHA = 7

/** the commit events the transcripts have and the log does not */
export class MissingCommitFinder {
  /** commit events in the transcripts whose session is in the log and which the log does not have: by event id, by sha (one a prefix of the other, at least 7 characters), or, without a sha, by time */
  static find(stored: ProcessEvent[], fromTranscripts: ReadEvent[], caseName: string): MissingCommit[] {
    const sessions = new Set(stored.map((e) => e.session_id))
    const known = new Map<string, string[]>()
    for (const e of stored) {
      if (e.event_type === 'commit') MissingCommitFinder.remember(known, e.session_id, e.commit_sha)
    }
    const ids = new Set(stored.map((e) => e.id))
    const fromGit = MissingCommitFinder.pairedByTime(stored, fromTranscripts, ids)
    const out: MissingCommit[] = []
    for (const e of fromTranscripts) {
      if (e.event_type !== 'commit' || !sessions.has(e.session_id) || ids.has(e.id) || fromGit.has(e.id)) continue
      ids.add(e.id)
      if ((known.get(e.session_id) ?? []).some((sha) => MissingCommitFinder.same(sha, e.commit_sha))) continue
      // the same commit can come from the main and an agent transcript: it is added once
      MissingCommitFinder.remember(known, e.session_id, e.commit_sha)
      out.push({ caseName, sessionId: e.session_id, event: e })
    }
    return out
  }

  /** ids of transcript commits without a sha that the log already has from git's own history, one for one */
  private static pairedByTime(stored: ProcessEvent[], fromTranscripts: ReadEvent[], ids: Set<string>): Set<string> {
    const open = fromTranscripts.filter((e) => e.event_type === 'commit' && e.commit_sha === '' && !ids.has(e.id))
    const paired = new Set<string>()
    for (const s of stored) {
      if (s.event_type !== 'commit' || !s.id.includes(':commit-')) continue
      const left = open.filter((e) => !paired.has(e.id))
      const i = CommitMatch.find(s.ts, left)
      if (i >= 0) paired.add(left[i]!.id)
    }
    return paired
  }

  private static remember(known: Map<string, string[]>, sessionId: string, sha: string): void {
    known.set(sessionId, [...(known.get(sessionId) ?? []), sha])
  }

  private static same(a: string, b: string): boolean {
    const [short, long] = a.length <= b.length ? [a, b] : [b, a]
    return short.length >= MIN_SHA && long.startsWith(short)
  }
}
