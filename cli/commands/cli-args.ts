export class CliArgs {
  readonly positional: string[] = []
  private readonly flags = new Map<string, string>()

  constructor(args: string[]) {
    for (let i = 0; i < args.length; i++) {
      const a = args[i]
      if (a.startsWith('--') && i + 1 < args.length) {
        this.flags.set(a, args[i + 1])
        i++
      } else this.positional.push(a)
    }
  }

  flag(name: string): string | undefined {
    return this.flags.get(name)
  }
}
