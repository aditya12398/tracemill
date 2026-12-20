const SCRIPT = 'f=$(jq -r ".tool_input.file_path // empty"); case "$f" in *.ts|*.tsx|*.js|*.jsx|*.mjs) bun build --no-bundle "$f" >/dev/null || exit 2;; *.json) jq empty "$f" || exit 2;; *.py) python3 -m py_compile "$f" || exit 2;; esac'
const MATCHER = 'Edit|Write|MultiEdit'

/** the PostToolUse hook that checks each edited file for syntax; the user installs it, nothing here does */
export class SyntaxLintHook {
  static script(): string {
    return SCRIPT
  }

  static entry(): object {
    return { matcher: MATCHER, hooks: [{ type: 'command', command: SyntaxLintHook.script() }] }
  }

  static configText(): string {
    return JSON.stringify({ hooks: { PostToolUse: [SyntaxLintHook.entry()] } }, null, 2)
  }

  static installCommand(): string {
    const entry = JSON.stringify(SyntaxLintHook.entry())
    return `mkdir -p .claude && { [ -f .claude/settings.json ] || echo "{}" > .claude/settings.json; } && jq --argjson h '${entry}' '.hooks.PostToolUse = (.hooks.PostToolUse // []) | if any(.hooks.PostToolUse[]; .hooks[0].command == $h.hooks[0].command) then . else .hooks.PostToolUse += [$h] end' .claude/settings.json > .claude/settings.json.new && mv .claude/settings.json.new .claude/settings.json`
  }
}
