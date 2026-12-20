import type { FailureMode } from './failure-mode'
import { CostRule } from './cost-rule'
import type { FailureModeRule } from './failure-mode-rule'
import { HookBlockRule } from './hook-block-rule'
import { LoopRule } from './loop-rule'
import { PermissionDenialRule } from './permission-denial-rule'
import { ReworkRule } from './rework-rule'
import { SyntaxEditRule } from './syntax-edit-rule'
import { ToolErrorRule } from './tool-error-rule'
import { WrongFileRule } from './wrong-file-rule'

const UNCLASSIFIED = 'Unclassified'

/** the eight failure modes of taxonomy v1, in priority order: a step takes the first mode that hits it */
export class FailureModeTaxonomy {
  static readonly MODES: FailureMode[] = [
    {
      id: 'syntax_edit',
      name: 'Syntax errors in edits',
      rule: 'An edit to a file is followed within 3 steps by a failed check, and then by another edit of the same file within 3 steps.',
      why_template: [
        'An edit to {target} left the file in a state the language could not read.',
        'The next check failed, so {count} steps were spent on one slip.',
        'Everything after a failed check sits on a file that does not work, so the fix has to come first.',
        'The model edited the same file again, which means the first edit was not checked when it was made.',
        'A check that runs right after every edit would have caught it at the cost of one step instead of three.',
      ],
      example: 'An Edit to a.ts was followed by a failed tsc and another Edit to a.ts.',
      handcheck_id: 'mode:syntax_edit',
    },
    {
      id: 'permission_denial',
      name: 'Permission denial',
      rule: 'A tool call was denied, so its friction record has the kind permission_denial.',
      why_template: [
        'The call to {tool} ({target}) was denied.',
        'A denial means the permission rules did not cover this action, or you declined it.',
        'Repeating the call, or going round the denial, cannot work without a change to the rules or a new approach.',
        'Each denied call still cost a step and interrupted the work.',
        'Allowing the safe, repeated actions in settings, or telling the model to ask instead of retry, removes the interruption.',
      ],
      example: 'A Bash call to git push was denied by the permission rules.',
      handcheck_id: 'mode:permission_denial',
    },
    {
      id: 'hook_block',
      name: 'Hook block',
      rule: 'A hook blocked the call, so its friction record has the kind hook_block.',
      why_template: [
        'A hook blocked the call to {tool} ({target}).',
        'A hook is a rule you or a plugin set; a block means the action broke that rule.',
        'The block message names the rule, so the model can change the step instead of repeating it.',
        'Repeating the same step gets the same block.',
        'Telling the model the rule up front, in CLAUDE.md, avoids the blocked attempt.',
      ],
      example: 'A hook blocked a Bash call before it ran.',
      handcheck_id: 'mode:hook_block',
    },
    {
      id: 'tool_error',
      name: 'Tool error',
      rule: 'A tool call failed and returned an error, so its friction record has the kind tool_error.',
      why_template: [
        'The call to {tool} ({target}) failed.',
        'A failed call returns an error instead of a result, so the step produced nothing.',
        'Common causes are a wrong path or argument, a missing file, or a command that does not exist here.',
        'Calling again without reading the error repeats the failure.',
        'Reading the error first, or checking that the file or command exists, turns a retry into a fix.',
      ],
      example: 'An Edit call failed and returned an error.',
      handcheck_id: 'mode:tool_error',
    },
    {
      id: 'wrong_file',
      name: 'Wrong file or lost context',
      rule: 'After a handoff (a compaction or an agent return), a failed call, a correction or files read again follow within 5 calls.',
      why_template: [
        'After a handoff or compaction, the work hit trouble within a few steps ({label}).',
        'A handoff or compaction drops detail the model had: which files were changed, which branch it was on, what the last test said.',
        'The model then acts on a memory that is partly gone, so it edits or reads the wrong file, or repeats work.',
        'The trouble shows as a failed step, a correction from you, or files read again.',
        'Checking the changed files, the branch and the last test result right after the handoff rebuilds what was lost.',
      ],
      example: 'A failed call came within 5 calls after a compaction.',
      handcheck_id: 'mode:wrong_file',
    },
    {
      id: 'loop',
      name: 'Going in circles (loops)',
      rule: 'The same step ran repeatedly within one task and kept failing.',
      why_template: [
        '{label}.',
        'A step that fails and is repeated unchanged fails the same way unless something differs between attempts.',
        'Nothing in the repeats changed the cause, so each run cost time and tokens and gave no new information.',
        'The loop ends only when the model changes its approach or someone stops it.',
        'A rule that stops after two failures forces that change earlier.',
      ],
      example: '`bun test` ran 4 times in a row and failed 3 times.',
      handcheck_id: 'mode:loop',
    },
    {
      id: 'rework',
      name: 'Redone work (rework)',
      rule: 'The run returned to an earlier stage, so that stage was entered more than once.',
      why_template: [
        'The work {label}.',
        'A stage is finished when its output is accepted; going back means the output was not accepted or was wrong.',
        'Each return repeats steps that were already paid for.',
        'The cause is usually a gap in the earlier stage\'s output that only showed up later.',
        'Checking the output before leaving a stage moves the discovery earlier, when it is cheaper.',
      ],
      example: 'The Specs stage was entered again after the Plan stage.',
      handcheck_id: 'mode:rework',
    },
    {
      id: 'cost',
      name: 'Spent a lot for little (cost)',
      rule: 'A task used more than the token or time limit with no commit, stage move or accepted edit.',
      why_template: [
        '{label}.',
        'This stretch of work used many tokens or much time and produced no commit, stage move or accepted edit.',
        'Effort without a visible result means the model was searching, not building.',
        'Nothing in the stretch told it to stop and check the scope.',
        'A limit that asks for a scope check at a set size turns a long search into a decision.',
      ],
      example: 'A task used 62000 tokens over 50000 with no commit, stage move or accepted edit.',
      handcheck_id: 'mode:cost',
    },
  ]

  static rules(): FailureModeRule[] {
    return FailureModeTaxonomy.MODES.map((mode) => FailureModeTaxonomy.ruleFor(mode))
  }

  static byId(id: string): FailureMode | null {
    return FailureModeTaxonomy.MODES.find((m) => m.id === id) ?? null
  }

  /** the name for display; '' or an unknown id gives 'Unclassified' */
  static label(id: string): string {
    return FailureModeTaxonomy.byId(id)?.name ?? UNCLASSIFIED
  }

  private static ruleFor(mode: FailureMode): FailureModeRule {
    switch (mode.id) {
      case 'syntax_edit': return new SyntaxEditRule(mode)
      case 'permission_denial': return new PermissionDenialRule(mode)
      case 'hook_block': return new HookBlockRule(mode)
      case 'tool_error': return new ToolErrorRule(mode)
      case 'wrong_file': return new WrongFileRule(mode)
      case 'loop': return new LoopRule(mode)
      case 'rework': return new ReworkRule(mode)
      case 'cost': return new CostRule(mode)
      default: throw new Error(`no rule for mode ${mode.id}`)
    }
  }
}
