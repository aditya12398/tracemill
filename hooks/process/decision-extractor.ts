export interface Question {
  question: string
  options: string[]
}

export class DecisionExtractor {
  static questions(input: unknown): Question[] {
    if (typeof input !== 'object' || input === null) return []
    const questions = (input as { questions?: unknown }).questions
    if (!Array.isArray(questions)) return []
    return questions.flatMap((entry): Question[] => {
      if (typeof entry !== 'object' || entry === null) return []
      const { question, options } = entry as { question?: unknown; options?: unknown }
      if (typeof question !== 'string' || !Array.isArray(options)) return []
      const labels = options.flatMap((o): string[] => {
        const label = (o as { label?: unknown } | null)?.label
        return typeof label === 'string' ? [label] : []
      })
      return [{ question, options: labels }]
    })
  }

  static choice(q: Question, answer: string, intentMax: number): string {
    const chosen = q.options.filter((label) => answer.includes(label))
    if (chosen.length > 0) return chosen.join(', ')
    return Array.from(answer).slice(0, intentMax).join('')
  }
}
