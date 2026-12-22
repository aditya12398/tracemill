export interface ProcessOptions { cwd: string; env: Record<string, string>; timeoutMs: number }

export interface ProcessResult { code: number | null; timedOut: boolean; stdout: string; durationMs: number; /** true when the start of the output was dropped */ cut?: boolean }

export interface ProcessRunner {
  /** rejects when the command cannot be started, for example when it does not exist */
  run(argv: string[], o: ProcessOptions): Promise<ProcessResult>
}
