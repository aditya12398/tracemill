import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

/** Where the plugin is installed. It is deleted and written again, so only a folder that is ours may be. */
export class InstallFolder {
  constructor(path) {
    this.path = path;
  }

  mayReplace() {
    if (!existsSync(this.path)) return true;
    if (!statSync(this.path).isDirectory()) return false;
    if (readdirSync(this.path).length === 0) return true;
    try {
      return JSON.parse(readFileSync(join(this.path, '.claude-plugin', 'plugin.json'), 'utf8')).name === 'pipeline';
    } catch {
      return false;
    }
  }
}
