import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const EDITOR_EXT_DIRS = [
  '.vscode',
  '.vscode-insiders',
  '.vscode-oss',
  '.cursor',
  '.windsurf',
];

const CLAUDE_EXT_PREFIX = 'anthropic.claude-code-';

/** Finds the Claude Code binary on PATH, via CLAUDE_BIN, or inside VS Code / editor extension folders. */
export class ClaudeFinder {
  constructor(exec, options = {}) {
    this.exec = exec;
    this.home = options.home || homedir();
    this.env = options.env || process.env;
    this.platform = options.platform || process.platform;
  }

  find() {
    if (this.env.CLAUDE_BIN && existsSync(this.env.CLAUDE_BIN)) {
      return { path: this.env.CLAUDE_BIN, source: 'env' };
    }
    if (this.works('claude')) {
      return { path: 'claude', source: 'path' };
    }
    const extBin = this.findInExtensions();
    if (extBin) {
      return { path: extBin, source: 'vscode-extension' };
    }
    return null;
  }

  works(bin) {
    try {
      const res = this.exec(bin, ['--version'], { encoding: 'utf8' });
      return res && res.status === 0;
    } catch {
      return false;
    }
  }

  findInExtensions() {
    const binaryName = this.platform === 'win32' ? 'claude.exe' : 'claude';
    const candidates = [];
    for (const editorDir of EDITOR_EXT_DIRS) {
      const extRoot = join(this.home, editorDir, 'extensions');
      if (!existsSync(extRoot)) continue;
      let entries = [];
      try {
        entries = readdirSync(extRoot);
      } catch {
        continue;
      }
      for (const entry of entries) {
        if (!entry.startsWith(CLAUDE_EXT_PREFIX)) continue;
        const bin = join(extRoot, entry, 'resources', 'native-binary', binaryName);
        if (existsSync(bin)) {
          candidates.push({ entry, bin });
        }
      }
    }
    candidates.sort((a, b) => a.entry.localeCompare(b.entry, undefined, { numeric: true }));
    return candidates.length > 0 ? candidates[candidates.length - 1].bin : null;
  }
}
