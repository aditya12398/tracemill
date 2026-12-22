/** The viewer runs on bun. Offers to install it with npm when the machine has none. */
export class BunPrerequisite {
  constructor(run, say, confirm, platform = process.platform) {
    this.run = run;
    this.say = say;
    this.confirm = confirm;
    this.platform = platform;
  }

  async ensure() {
    if (this.#present()) return true;
    this.say('bun is needed to build the graph and was not found.');
    if (!(await this.confirm('Install it now with: npm install -g bun ?'))) {
      this.say('bun was not installed. Recording works without bun; to see the graph, run npm install -g bun or see https://bun.sh');
      return false;
    }
    // npm is a .cmd file on Windows, which only a shell can start
    const installed = this.run('npm', ['install', '-g', 'bun'], { shell: this.platform === 'win32', stdio: 'inherit' }).status === 0;
    if (installed && this.#present()) {
      this.say('bun installed.');
      return true;
    }
    this.say('Could not install bun. Recording works without it; to see the graph, install it from https://bun.sh');
    return false;
  }

  #present() {
    return this.run('bun', ['--version']).status === 0;
  }
}
