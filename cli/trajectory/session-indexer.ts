/** `refresh`: its log was not read now, only its stored tasks are out of date */
export interface IndexTarget { folder: string; session: string; refresh?: boolean }
export interface SessionIndexer { index(targets: IndexTarget[]): Promise<number> }   // returns task rows written

export class NoIndexer implements SessionIndexer {
  async index(): Promise<number> { return 0 }
}
