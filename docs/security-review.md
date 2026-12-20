# Security Review (Task 38a)

- **Date:** 2026-12-21
- **Branch:** `feature/security-review` (base `integration/v0.9`, commit `1e192e9`)
- **Scope:** `cli/`, `hooks/`, `bin/`, repository dependencies and configuration

## 1. Semgrep Summary

Command:

```bash
semgrep scan --config auto cli hooks bin
```

Exact scan summary:

```text
Scan Summary
- Status: completed successfully (exit 0)
- Findings: 40 (40 blocking)
- Rules run: 213 (Semgrep OSS ruleset; Pro rules unavailable without login)
- Targets scanned: 770 (git-tracked files in cli, hooks, bin)
- Parsed lines: ~100.0%
```

Breakdown of all 40 findings (by rule and file+line):

| Rule | Count | File & Line(s) | Status | 1-line Reason |
| ---- | ----- | -------------- | ------ | ------------- |
| `prototype-pollution-loop` | 1 | `cli/config/atomic-config-writer.ts:94` | Rejected (false positive) | Paths come solely from the static `ConfigKeys` table and line 93 checks `Object.hasOwn(at, part)`. |
| `prototype-pollution-loop` | 1 | `cli/query/content-switch.ts:14` | Rejected (false positive) | Read-only traversal of the constant key `'signals.content'`; never mutates any object. |
| `detect-non-literal-regexp` | 1 | `cli/evidence/old-tab-scan.ts:49` | Rejected (false positive) | `tag` is constrained by `/<([a-zA-Z][\w-]*)\b/` (ASCII identifier chars only, no regex metacharacters). |
| `detect-non-literal-regexp` | 1 | `cli/evidence/old-tab-scan.ts:58` | Rejected (false positive) | `name` comes solely from the constant array `['Timeline', 'Hotspots', 'Proposals', 'Flags']`. |
| `detect-non-literal-regexp` | 1 | `hooks/process/activity-map.ts:40` | Rejected (low risk / local config) | Compiles `rule.path` from the user's own local `process-config.json` (validated and caught in `try/catch`). |
| `detect-non-literal-regexp` | 1 | `hooks/process/config.ts:177` | Rejected (false positive) | Syntax-checks regex strings from local `process-config.json` inside `try/catch` without executing them. |
| `detect-non-literal-regexp` | 1 | `hooks/process/prompt-tagger.ts:28` | Rejected (low risk / local config) | Compiles patterns from local `process-config.json` inside `try/catch`; input length is capped at 400 code points. |
| `detect-non-literal-regexp` | 1 | `hooks/process/signals/test-report-reader.ts:65` | Rejected (false positive) | `word` is strictly one of the three hardcoded literals `'passed'`, `'failed'`, `'skipped'`. |
| `detected-aws-access-key-id-value` | 1 | `cli/evidence/redaction-check.ts:11` | Rejected (false positive) | Synthetic alphabetic placeholder seed used to verify `Redactor` strips AWS-shaped keys (value redacted here). |
| `detected-github-token` | 2 | `cli/trajectory/jsonl-ingestor.spec.ts:254`, `cli/trajectory/step-mapper.spec.ts:46` | Rejected (false positive) | Synthetic alphanumeric placeholder tokens in unit tests asserting redaction behavior (values redacted here). |
| `insecure-object-assign` | 1 | `cli/viewer/client/event-codec.ts:102` | Rejected (low / defense-in-depth note) | Decodes `EXTRA_BIT` JSON from local packed event logs; see Hardening Notes below. |
| `unknown-value-with-script-tag` | 28 | `cli/report/client/compare-runs-page.spec.ts:198-199`, `compare-setups-page.spec.ts:267`, `overview-page.spec.ts:128,131`, `problems-causes-page.spec.ts:152`, `problems-files-page.spec.ts:157(x2),158`, `problems-findings-page.spec.ts:144,146`, `problems-rules-page.spec.ts:98`, `score-method-page.spec.ts:134-135`, `score-page.spec.ts:202-203`, `settings-access-page.spec.ts:110-111`, `settings-judge-page.spec.ts:143`, `step-detail-drawer.spec.ts:123`, `cli/report/report-builder.spec.ts:19,20,21,23,24,26,28,29` | Rejected (false positive) | Unit tests passing fixtures or intentional XSS payloads; shipped `ReportBuilder` escapes `<` as `\u003c` and sets a strict CSP. |

Total accounted for: `1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1 + 2 + 1 + 28 = 40`.

## 2. Trivy Summary

Command:

```bash
trivy fs --scanners vuln,secret,misconfig .
```

Exact scan summary (Trivy v0.76.2):

```text
- INFO Number of language-specific files num=0
- INFO Detected config files num=0

Target                                  | Type | Vulnerabilities | Secrets | Misconfigurations
----------------------------------------|------|-----------------|---------|------------------
cli/evidence/redaction-check.ts         | text |        -        |    2    |        -
cli/trajectory/jsonl-ingestor.spec.ts   | text |        -        |    1    |        -
cli/trajectory/step-mapper.spec.ts      | text |        -        |    1    |        -
```

Vulnerabilities: **0**. Misconfigurations: **0**. Secrets: **4 CRITICAL** (all synthetic placeholders; no real secrets found; values omitted):

| Rule | File & Line | Status | 1-line Reason |
| ---- | ----------- | ------ | ------------- |
| `aws-access-key-id` | `cli/evidence/redaction-check.ts:11` | Rejected (false positive) | Synthetic placeholder seed (`AKIA` + alphabet) used to test redaction. |
| `github-pat` | `cli/evidence/redaction-check.ts:10` | Rejected (false positive) | Synthetic placeholder seed (`ghp_` + alphabet/digits) used to test redaction. |
| `github-pat` | `cli/trajectory/jsonl-ingestor.spec.ts:254` | Rejected (false positive) | Synthetic placeholder token in a unit test verifying redaction in ingestor rows. |
| `github-pat` | `cli/trajectory/step-mapper.spec.ts:46` | Rejected (false positive) | Synthetic placeholder token in a unit test verifying redaction in `StepMapper`. |

## 3. Verification & Hardening Notes

- **No confirmed real secrets** were found in the repository.
- **No known dependency vulnerabilities or misconfigurations** were reported (`package.json` has zero runtime dependencies).
- **No unsafe DOM sinks** (`innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `eval(`, `new Function`) appear in shipped code under `cli/report/client/`, `cli/viewer/client/`, or `hooks/`.
- **Hostile-input & containment tests:** added in `cli/security/report-security.spec.ts`, verifying `<script` count === 2, zero unescaped `on[a-z]+=` attributes, `\u003c` escaping, strict `default-src 'none'` SHA-256 CSP, path traversal containment in `ForgetCommand` and `ExportCommand`, and `0600` file mode for generated reports.
- **Low / defense-in-depth observations (not blocking):**
  1. `cli/viewer/client/event-codec.ts:102` uses `Object.assign(e, JSON.parse(...))` when decoding `EXTRA_BIT` fields; filtering out `__proto__` / `constructor` / `prototype` keys would harden against tampered local log files.
  2. `hooks/process/event-store.ts:81` sanitizes case names with `replace(/[^A-Za-z0-9._-]/g, '_')` but does not reject exact `'..'` or `'.'`, which resolves inside `pipelineDir` (one level above `eventsRoot`). `ForgetCommand` already blocks `'..'` and symlinks via `isHostileName` and `realpath`.
