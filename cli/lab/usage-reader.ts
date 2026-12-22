/** tokens: null when the output names none */
export interface LabUsage { tokens: number | null; modelSteps: number; codeSteps: number; mistakes: string[] }

export interface UsageReader {
  read(stdout: string): LabUsage
}
