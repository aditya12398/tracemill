/** Judge models that may run locally. Licences were checked earlier by web search only; this list is the single place to change. */
export class LocalModelAllowlist {
  static readonly ENTRIES: { id: string; display: string; pattern: RegExp; licence: 'Apache-2.0' }[] = [
    { id: 'selene-mini', display: 'Selene Mini 8B', pattern: /selene.*mini/i, licence: 'Apache-2.0' },
    { id: 'flow-judge', display: 'Flow Judge 3.8B', pattern: /flow[-_ ]?judge/i, licence: 'Apache-2.0' },
  ]

  /** the display name when a server's model name is allowlisted, else null */
  static match(modelName: string): string | null {
    return LocalModelAllowlist.ENTRIES.find((e) => e.pattern.test(modelName))?.display ?? null
  }
}
