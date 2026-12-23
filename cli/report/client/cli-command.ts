/**
 * The one way the report writes a terminal command. `npx tracemill@beta <command>` runs the installed
 * program (bin/install.mjs passes any command other than install, update and uninstall to it).
 * Slash commands such as /tracemill judge claude are Claude Code commands and are left alone.
 */
export class CliCommand {
  static readonly PREFIX = 'npx tracemill@beta'

  /** `args` is the command after the program name; a leading `tracemill` or `npx tracemill` is taken off first */
  static of(args: string): string {
    const rest = args.trim().replace(/^(npx\s+)?tracemill(@\S+)?\s+/, '')
    return `${CliCommand.PREFIX} ${rest}`
  }

  /** a command that takes the project name; with none known, the placeholder <project> */
  static project(command: string, caseName: string): string {
    return CliCommand.of(`${command} ${caseName.trim() || '<project>'}`)
  }

  /** every `tracemill <word>` in a sentence becomes `npx tracemill@beta <word>`; `/tracemill` stays */
  static inText(text: string): string {
    return text.replace(/(^|[^/\w-])(?:npx\s+)?tracemill(?:@\S+)?(?=\s+[a-z])/g, `$1${CliCommand.PREFIX}`)
  }
}
