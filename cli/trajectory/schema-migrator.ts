export interface SchemaMigrator { migrate(db: import('bun:sqlite').Database): number }  // returns the version reached
