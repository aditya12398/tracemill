#!/usr/bin/env node
// Installs the pipeline plugin into Claude Code. No dependencies.
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BunPrerequisite } from './bun-prerequisite.mjs';
import { ClaudeFinder } from './claude-finder.mjs';
import { HistoryOffer } from './history-offer.mjs';
import { InstallFolder } from './install-folder.mjs';
import { TerminalQuestion } from './terminal-question.mjs';

const pkg = join(dirname(fileURLToPath(import.meta.url)), '..');
const home = process.env.CLAUDE_PROCESS_VIEW_HOME || join(homedir(), '.claude', 'pipeline-plugin');
const parts = ['.claude-plugin/plugin.json', '.claude-plugin/marketplace.json', 'package.json', 'bin', 'hooks', 'cli', 'types', 'tsconfig.json', 'LICENSE', 'README.md'];

const exec = (c, a, o) => spawnSync(c, a, { encoding: 'utf8', ...o });
const say = (m) => console.log(`tracemill: ${m}`);
const die = (m) => { console.error(`tracemill: ${m}`); process.exit(1); };

const cmd = process.argv[2] || 'install';
const found = new ClaudeFinder(exec).find();
const claudeBin = found ? found.path : 'claude';
const run = (args) => spawnSync(claudeBin, args, { encoding: 'utf8' });
const removeHome = () => {
  if (!new InstallFolder(home).mayReplace()) die(`${home} is not empty and is not an earlier install, so it is left alone. If it is a broken Tracemill install, delete that folder and run this again; or set CLAUDE_PROCESS_VIEW_HOME to a new folder.`);
  rmSync(home, { recursive: true, force: true });
};

if (cmd === 'uninstall') {
  if (!found) die('Claude Code was not found, so nothing was removed: it has to take the plugin out of its own settings. Put claude on your PATH, or set CLAUDE_BIN=/path/to/claude, and run this again.');
  for (const args of [['plugin', 'uninstall', 'pipeline@pipeline'], ['plugin', 'marketplace', 'remove', 'pipeline']]) {
    const done = run(args);
    const said = `${done.stderr ?? ''}${done.stdout ?? ''}${done.error?.message ?? ''}`.trim();
    // already gone is what was asked for
    if (done.status !== 0 && !/\b(?:plugin|marketplace) (?:["'][^"'\n]+["'] )?(?:is )?not (?:found|installed)\b/i.test(said)) die(`not removed, claude ${args.join(' ')} failed:\n${said}`);
  }
  removeHome();
  say('removed. Your event logs in ~/.claude/pipeline are untouched.');
} else if (cmd === 'install' || cmd === 'update') {
  console.log('\nTracemill: local telemetry for coding harnesses\n');
  if (!found) {
    die('Claude Code not found on PATH or in VS Code extensions. Install it from https://claude.com/claude-code, set CLAUDE_BIN=/path/to/claude, or import existing VS Code/agy logs directly with bun cli/main.ts backfill --recent 30 (or import-agy --recent 30).');
  }
  if (found.source === 'vscode-extension') {
    say(`using Claude Code binary from VS Code extension: ${found.path}`);
  }
  removeHome();
  mkdirSync(home, { recursive: true });
  for (const p of parts) if (existsSync(join(pkg, p))) cpSync(join(pkg, p), join(home, p), { recursive: true });
  run(['plugin', 'marketplace', 'remove', 'pipeline']);
  const add = run(['plugin', 'marketplace', 'add', home]);
  if (add.status !== 0) die(`marketplace add failed:\n${add.stderr || add.stdout}`);
  const inst = run(['plugin', 'install', 'pipeline@pipeline']);
  if (inst.status !== 0) die(`plugin install failed:\n${inst.stderr || inst.stdout}`);
  say(cmd === 'update' ? 'updated. Start a new Claude Code session to use it.' : 'installed. Start a new Claude Code session; every project is now recorded.');
  say(`The program is in ${home}. Run its commands from there: bun cli/main.ts`);
  const question = new TerminalQuestion();
  const bun = await new BunPrerequisite(exec, say, (q) => question.yes(q)).ensure();
  if (bun) say('Run /process-view in a project to open its process graph.');
  if (cmd === 'install' && bun) await new HistoryOffer(exec, say, (q) => question.yes(q)).offer(home);
  else if (cmd === 'install') say(`To import past sessions later: bun ${join(home, 'cli', 'main.ts')} backfill --recent 30`);
} else {
  const installed = join(home, 'cli', 'main.ts');
  // the demo uses made-up data and no part of Claude Code, so it runs from this package before anything is installed
  const program = cmd === 'demo' && !existsSync(installed) ? join(pkg, 'cli', 'main.ts') : installed;
  const help = cmd === 'help' || cmd === '--help' || cmd === '-h';
  if (help) console.log('usage: npx tracemill@beta [install|update|uninstall], or any command of the installed program\n       npx tracemill@beta demo works before installing: a report on made-up data\n');
  if (!existsSync(program)) {
    if (!help) console.error(`tracemill: ${cmd} needs the installed program. Run first: npx tracemill@beta install`);
    process.exit(help ? 0 : 1);
  }
  const done = spawnSync('bun', [program, ...process.argv.slice(2)], { stdio: 'inherit' });
  if (done.error) die('bun was not found. Install it with: npm install -g bun');
  process.exit(done.status ?? 1);
}
