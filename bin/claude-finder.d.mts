export class ClaudeFinder {
  constructor(exec: (...args: never[]) => unknown, options?: { home?: string; env?: Record<string, string | undefined>; platform?: string })
  find(): { path: string; source: string } | null
}
