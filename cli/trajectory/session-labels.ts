export interface SessionLabels {
  titles(ids: string[]): Promise<Record<string, string>>
  branches(ids: string[]): Promise<Record<string, string>>
}

export class NoLabels implements SessionLabels {
  async titles(): Promise<Record<string, string>> { return {} }
  async branches(): Promise<Record<string, string>> { return {} }
}
