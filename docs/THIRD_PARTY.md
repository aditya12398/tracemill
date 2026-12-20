# Third-Party Notices

Tracemill is licensed under the [MIT License](../LICENSE).

## Runtime Dependencies

Tracemill has **zero bundled third-party JavaScript runtime dependencies**.

`package.json` declares no `dependencies`, `devDependencies`, `peerDependencies`, or `optionalDependencies`. There is no lockfile and no `node_modules` tree shipped in the npm tarball.

## Host & Platform Runtime APIs

Tracemill relies only on APIs provided by the user's local environment:

| Component | Role | License | Bundled? |
| --- | --- | --- | --- |
| Node.js (`>=18`) built-ins (`node:*`) | Installer CLI (`bin/install.mjs`) | MIT (Node.js) | No — provided by user's Node.js |
| Bun built-ins (`bun:*`, `bun:sqlite`) | Analysis CLI and test runner | MIT (Bun) | No — provided by user's Bun |
| Claude Code plugin SDK (`claude-code`, `claude-code/testing`) | Host plugin hooks and tests | Proprietary (Anthropic) | No — provided by Claude Code host |

## Fonts

| Asset | License | How used |
| --- | --- | --- |
| IBM Plex Sans | SIL Open Font License 1.1 (OFL-1.1) | **Referenced by name only** in CSS `font-family` stacks (fallback: `system-ui, sans-serif`). Not embedded, bundled, or downloaded from a CDN. |
| IBM Plex Mono | SIL Open Font License 1.1 (OFL-1.1) | **Referenced by name only** in CSS `font-family` stacks (fallback: `ui-monospace, monospace`). Not embedded, bundled, or downloaded from a CDN. |

Because no font files or remote `@font-face` rules are included, generated HTML reports work completely offline and render with the user's installed IBM Plex fonts if present or the system fallback otherwise.
