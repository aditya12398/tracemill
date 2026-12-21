# Changelog

All notable changes to Tracemill are documented here. Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [0.9.0-beta.1] - 2026-12-21

### Added
- **Five-tab report (`ReportBuilder`):** `Overview`, `Score`, `Work` (`Flow`, `Tasks`, `Paths`, `Helpers`), `Problems` (`Causes and fixes`, `All findings`, `Files`, `Rules`), and `Compare` (`Setups`, `Runs`, `Cost`), plus read-only `Settings` pages (`AI check judge`, `Thresholds`, `Privacy and data`, `Agent access and trajectories`) and `First run` with health banners (`Log unreadable`, `Recorder off`, `Gap in the log`, `Importing`, `Demo data`).
- **Score and grade:** 0–100 composite score, grades A–E, six axes (`Success`, `Reliability`, `Focus`, `Efficiency`, `Autonomy`, `Quality`), task-mode weighting, `Early estimate` / `Small sample` hover popovers, `Benchmarks`, and `Method` (with self-preference note and `Copy the method for an LLM`).
- **Failure modes and fixes:** 8 failure modes with 5-step why chains and ranked fix options (`hook`/`tool`, `CLAUDE.md`, planned wave 2 `guard`), all strictly read-only with copy-able commands.
- **Hotspots (`Problems → Files`):** files ranked by trouble events per touch (`>= 3` sessions and `>= 5` touches), 30-day and all-history views, per-file breakdown with `Why?` evidence links, and status line integration.
- **Trajectory database & CLI:** local SQLite derived index (`trajectories.db`), `migrate` (with timestamped backup), `restore`, `ingest` (budgeted 30 s rule), `query score|failures|hotspots|steps`, `hotspots`, `judge mark|test|show`, `config`, `baselines`, `handcheck`, `fix`, `forget`, and `doctor` (`--json`).
- **Live demo (`docs/demo/index.html`):** self-contained single HTML report built from made-up data (`26` tasks, `22` finished, `6` sessions, `5` ranked hotspots, `8` failure modes, `0` network calls, `484 KB`, personal paths scrubbed).
- **Security, accessibility, and supply chain:** `SECURITY.md`, `docs/security-review.md`, `docs/THIRD_PARTY.md`, `docs/troubleshooting.md`, `docs/uninstall.md`, `docs/compatibility.md`, `CONTRIBUTING.md`, issue templates, draft `.github/workflows/release.yml`, and tarball cleanup excluding tests/fixtures.

### Changed
- `view` and `demo` now generate the v0.9 five-tab report by default (`view --legacy` preserves the 0.8 viewer during beta).
- `export` adds `--format md|html` alongside `csv|xes`.
- Dark muted token aligned to `#a89e8e` (matching Penpot board 27).
- `ReportShell` isolates `<div class="tm-page-host">` so sub-page redraws never clear health or truncation banners.

### Notes
- Benchmark figures in `cli/benchmarks/benchmarks.json` are `demo: true` example values until verified against published sources.
- Score curve anchors, floors, and mode weights are drafts until owner ranks 10 sessions (`X3`).
- Windows is untested and not supported.
- Beta release intended for feedback via `npm publish --tag beta` / `v0.9.0-beta.1` pre-release before cutting final `0.9.0`.
