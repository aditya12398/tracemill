/** Wording for the "Answers from each page" block on Overview (v0.9.3). */
export const OVERVIEW_ANSWERS_WORDS = {
  title: 'Answers from each page',
  sub: 'One line per question. Each opens the page that answers it.',
  scoreAbove(diff: number, usual: number): string {
    return `, ${diff} above your usual ${usual}`
  },
  scoreBelow(diff: number, usual: number): string {
    return `, ${Math.abs(diff)} below your usual ${usual}`
  },
  scoreMissing(neededTotal: number, finishedTotal: number): string {
    return `Scores start after ${neededTotal} tasks with an end; you have ${finishedTotal}.`
  },
  scoreMissingGeneric: 'Scores start after enough tasks with an end.',
  patternsAnswer(count: number, lost: number, total: number, leader: string): string {
    const verb = count === 1 ? 'pattern makes up' : 'patterns make up'
    return `${count} ${verb} ${lost === total ? `the ${total}` : `${lost} of the ${total}`} minutes lost; ${leader} leads.`
  },
  patternsMissing: 'No patterns found yet.',
  filesAnswer(path: string, ratio: string): string {
    return `${path} has ${ratio} the usual trouble per touch.`
  },
  filesTwice: 'twice',
  filesMissing: 'No file is ranked yet (needs 5 touches across 3 tasks).',
  beforeAfterMissing: 'Pick two sides on Before and after to compare them.',
  costAnswer(thinking: number, waiting: number): string {
    return `Thinking ${thinking}%, waiting for you ${waiting}%.`
  },
  costMissing: 'No sessions in this range.',
  judgeOff: 'The AI check is off.',
  judgeMissing: 'The AI check has not run yet.',
  judgeAnswer(yes: number, no: number, unsure: number): string {
    return `On; ${yes} yes, ${no} no, ${unsure} unsure so far.`
  },
  judgeAgreement(right: number, of: number): string {
    return ` Agrees with your marks on ${right} of ${of} steps.`
  },
  harnessMissing: 'Not measured yet. The curve starts at round 3.',
  harnessAnswer: (round: number, pct: number, base: number): string => `Round ${round}: ${pct}% of unseen tasks finished, against ${base}% for the bare agent.`,
  harnessAnswerNoBase: (round: number, pct: number): string => `Round ${round}: ${pct}% of unseen tasks finished. No baseline run yet.`,
  lines: {
    score: { question: 'How am I doing?', label: 'Score' },
    causes: { question: 'What is going wrong?', label: 'Causes and fixes' },
    files: { question: 'Where does it happen?', label: 'Files' },
    beforeAfter: { question: 'Did my last change help?', label: 'Before and after' },
    cost: { question: 'Where did the time go?', label: 'Cost' },
    judge: { question: 'Can I trust the AI check?', label: 'AI check' },
    harness: { question: 'Is my harness getting better?', label: 'Harness' },
  },
} as const
