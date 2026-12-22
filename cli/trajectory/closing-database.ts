import { Database, type Statement } from 'bun:sqlite'

/** a database whose close is done when it returns: bun otherwise keeps the connection, and may still change the files, until the last statement is collected */
export class ClosingDatabase extends Database {
  private readonly statements = new Set<WeakRef<Statement>>()

  override prepare(...args: Parameters<Database['prepare']>): ReturnType<Database['prepare']> {
    const s = super.prepare(...args)
    this.statements.add(new WeakRef(s as Statement))
    return s
  }

  override close(throwOnError?: boolean): void {
    for (const ref of this.statements) ref.deref()?.finalize()
    this.statements.clear()
    super.close(throwOnError)
  }
}
