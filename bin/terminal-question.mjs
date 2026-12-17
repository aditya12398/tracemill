import { createInterface } from 'node:readline';

/** A yes or no question where Enter means yes; with nobody to ask, the answer is no. */
export class TerminalQuestion {
  constructor(input = process.stdin, output = process.stdout) {
    this.input = input;
    this.output = output;
  }

  yes(question) {
    if (!this.input.isTTY) return Promise.resolve(false);
    const lines = createInterface({ input: this.input, output: this.output });
    return new Promise((resolve) => {
      lines.on('close', () => resolve(false));
      lines.question(`${question} [Y/n] `, (answer) => {
        resolve(/^(y|yes)?$/i.test(answer.trim()));
        lines.close();
      });
    });
  }
}
