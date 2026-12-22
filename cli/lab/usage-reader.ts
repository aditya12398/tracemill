export interface LabUsage { tokens: number; modelSteps: number; codeSteps: number; mistakes: string[] }

export interface UsageReader {
  read(stdout: string): LabUsage
}
