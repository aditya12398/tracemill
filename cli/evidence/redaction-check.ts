export class RedactionCheck {
  static readonly SEEDS: string[] = []

  static leaks(text: string, seeds: string[] = RedactionCheck.SEEDS): string[] {
    throw new Error('not implemented')
  }

  static residual(text: string): boolean {
    throw new Error('not implemented')
  }
}
