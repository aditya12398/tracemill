/** tokens: null when the output names none */
export interface LabUsage { tokens: number | null; modelSteps: number; codeSteps: number; mistakes: string[] }

export interface UsageReader {
  /** `cut`: the start of the output is missing, so a sum over messages would be too small */
  read(stdout: string, cut?: boolean): LabUsage
}
