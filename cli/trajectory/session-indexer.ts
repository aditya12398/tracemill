export interface IndexTarget { folder: string; session: string }
export interface SessionIndexer { index(targets: IndexTarget[]): Promise<number> }   // returns task rows written

export class NoIndexer implements SessionIndexer {
  async index(): Promise<number> { return 0 }
}
