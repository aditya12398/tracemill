const ID = /\bclaude-(opus|sonnet|haiku|fable)-(\d+)-(\d+)(?:-\d{8})?\b/g

/** The name a person reads for a model: claude-sonnet-5-5 is Sonnet 5.5. Names it does not know are kept. */
export class ModelName {
  static of(id: string): string {
    return ModelName.inText(id)
  }

  static inText(text: string): string {
    return text.replace(ID, (_m, family: string, major: string, minor: string) => `${family.charAt(0).toUpperCase()}${family.slice(1)} ${major}.${minor}`)
  }
}
