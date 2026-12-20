/** the judge cannot be reached at all; the message is plain text for the user */
export class JudgeUnavailable extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'JudgeUnavailable'
  }
}
