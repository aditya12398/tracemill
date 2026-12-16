import { Canvas } from './canvas'
import { NAMES, type AgentRun, type FlowLog, type Mood } from './flow'

export const HEIGHT = 38

const NARROWEST = 32
const WIDEST = 98
const FULL_FROM = 59 // three boxes wide enough for the full names
const SHORT_FROM = 37 // below this the steps go in one column
const ROW = 6
const AGENTS_Y = 28
const SHOWN = 4
const FADE_MS = 20_000

const ORANGE = 0xd77757
const YELLOW = 0xebc33c
const RED = 0xe14b4b
const GREEN = 0x5fc373
const GREY = 0x828282
const DIM = 0x505050
const WHITE = 0xe1e1e1
const BLUE = 0x6ea0e6
const AMBER = 0xdca050
const LEAF = 0x6ebe82

// column, row, phase colour; the path snakes left to right, then back
const PLACES: [number, number, number][] = [
  [0, 0, BLUE], [1, 0, BLUE], [2, 0, BLUE], [2, 1, BLUE], [1, 1, BLUE], [0, 1, AMBER],
  [0, 2, AMBER], [1, 2, AMBER], [2, 2, LEAF], [2, 3, LEAF], [1, 3, LEAF],
]

const SHORT = ['Reqs', 'Visual', 'Specs', 'Backend', 'Proof', 'Build', 'Test', 'Approve', 'Beta', 'Release', 'Record']

type Layout = { width: number; box: number; gap: number; names: string[]; isList: boolean }

function layoutFor(columns: number): Layout {
  const width = Math.max(NARROWEST, Math.min(WIDEST, Math.floor(columns)))
  if (width < SHORT_FROM) return { width, box: 18, gap: 0, names: NAMES, isList: true }
  const isFull = width >= FULL_FROM
  const smallest = isFull ? 17 : 11
  const gap = Math.max(2, Math.min(9, Math.floor((width - 2 - 3 * smallest) / 2)))
  const box = Math.min(26, Math.floor((width - 2 - 2 * gap) / 3))
  return { width, box, gap, names: isFull ? NAMES : SHORT, isList: false }
}

type Pose = [string, string, string]
const STAND: Pose = [' ▐▛███▜▌ ', '▝▜█████▛▘', '  ▘▘ ▝▝  ']
const ARMS: Pose = ['▗▐▛███▜▌▖', ' ▜█████▛ ', '  ▝▘ ▘▝  ']
const DANCE: Pose[] = [
  STAND, ARMS, STAND,
  [' ▐▛███▜▌▗', '▝▜█████▛ ', ' ▝▘   ▘▝ '],
  STAND,
  ['▖▐▛███▜▌ ', ' ▜█████▛▘', ' ▘▝   ▝▘ '],
]
const WALK: Pose[] = [
  [' ▐▛███▜▌ ', ' ▜█████▛ ', '  ▘▘ ▝▝  '],
  [' ▐▛███▜▌ ', ' ▜█████▛ ', '   ▘▘▝▝  '],
]
const MINI: [string, string][] = [['▐▛█▜▌', ' ▘ ▝ '], ['▐▛█▜▌', ' ▝ ▘ ']]

const LOOK: Record<Mood, [number, string]> = {
  working: [ORANGE, 'working'],
  waiting: [YELLOW, 'waiting for you'],
  delegating: [BLUE, 'waiting on agents'],
  stuck: [RED, 'stuck'],
  done: [GREEN, 'step complete'],
  walking: [ORANGE, 'moving on'],
  party: [ORANGE, 'released'],
  asleep: [GREY, 'idle'],
  finished: [GREEN, 'finished'],
}

export class Chart {
  private layout = layoutFor(62)

  constructor(private readonly log: FlowLog) {}

  static words(mood: Mood): string {
    return LOOK[mood][1]
  }

  static dots(stage: number): string {
    return NAMES.map((_, i) => (i < stage ? '●' : i === stage ? '◉' : '○')).join('')
  }

  draw(now: number, tick: number, columns = 62): Canvas {
    this.layout = layoutFor(columns)
    const { width } = this.layout
    const canvas = new Canvas(width, HEIGHT)
    const { stage, project } = this.log.data
    const mood = this.log.mood(now)
    canvas.put(1, 0, project.toUpperCase().slice(0, width - 12), WHITE)
    canvas.put(width - 9, 0, `${String(stage + 1).padStart(2)} of 11`, GREY)
    this.arrows(canvas, tick)
    NAMES.forEach((_, i) => this.box(canvas, i, mood, tick))
    this.mascot(canvas, mood, now, Math.floor(tick))
    canvas.put(1, AGENTS_Y - 3, `${Chart.dots(stage)}  ${NAMES[stage]} · ${LOOK[mood][1]}`, LOOK[mood][0])
    if (mood === 'waiting' || mood === 'asleep') this.ask(canvas)
    this.agents(canvas, now, Math.floor(tick))
    return canvas
  }

  /** What the person has to do, on up to two lines. */
  private ask(canvas: Canvas): void {
    const room = this.layout.width - 2
    let rest = `YOU: ${this.log.data.next || 'answer in the chat above'}`
    for (let line = 0; line < 2 && rest; line++) {
      const cut = rest.length <= room ? rest.length : rest.lastIndexOf(' ', room)
      const end = cut > 0 ? cut : room
      canvas.put(1, AGENTS_Y - 2 + line, rest.slice(0, end), YELLOW)
      rest = rest.slice(end).trimStart()
    }
  }

  private origin(i: number): [number, number] {
    if (this.layout.isList) return [1, 2 + i * 2]
    const [column, row] = PLACES[i] ?? [0, 0]
    const { box, gap } = this.layout
    return [1 + column * (box + gap), 1 + row * ROW + 3]
  }

  private arrows(canvas: Canvas, tick: number): void {
    const { stage } = this.log.data
    const { box, gap, isList } = this.layout
    for (let i = 0; i < NAMES.length - 1; i++) {
      const [x1, y1] = this.origin(i)
      const [x2, y2] = this.origin(i + 1)
      const isFlowing = i + 1 === stage
      const colour = isFlowing ? ORANGE : i < stage ? GREEN : DIM
      const path: [number, number][] = []
      if (isList) path.push([x1 + 1, y1 + 1])
      else if (y1 === y2) {
        const left = Math.min(x1, x2) + box
        for (let n = 0; n < gap; n++) path.push([left + n, y1 + 1])
        if (x2 < x1) path.reverse()
      } else {
        for (let y = y1 + 3; y < y2; y++) path.push([x1 + Math.floor(box / 2), y])
      }
      const head = y1 !== y2 ? '▼' : x2 > x1 ? '▶' : '◀'
      path.forEach(([x, y], n) =>
        canvas.put(x, y, n === path.length - 1 ? head : y1 === y2 ? '─' : '│', colour),
      )
      const dot = path[Math.floor(tick) % path.length]
      if (isFlowing && dot) canvas.put(dot[0], dot[1], '●', WHITE)
    }
  }

  private box(canvas: Canvas, i: number, mood: Mood, tick: number): void {
    const [x, y] = this.origin(i)
    const { stage } = this.log.data
    const { box, names, isList } = this.layout
    const isDone = i < stage
    const isHere = i === stage && mood !== 'walking'
    const colour = isHere ? LOOK[mood][0] : isDone ? (PLACES[i]?.[2] ?? GREY) : GREY
    const mark = isDone ? '●' : isHere ? '◉' : '○'
    if (isList) {
      canvas.put(x, y, `${mark} ${names[i]}`, isHere ? LOOK[mood][0] : colour)
      return
    }
    const [tl, flat, tr, side, bl, br] = isHere ? '╔═╗║╚╝' : '╭─╮│╰╯'
    canvas.put(x, y, `${tl}${flat?.repeat(box - 2)}${tr}`, colour)
    canvas.put(x, y + 1, `${side}${' '.repeat(box - 2)}${side}`, colour)
    canvas.put(x, y + 2, `${bl}${flat?.repeat(box - 2)}${br}`, colour)
    canvas.put(x + (box > 12 ? 2 : 1), y + 1, `${mark} ${names[i]}`.slice(0, box - 2), isHere ? WHITE : colour)
    const busy = this.log.running().filter(one => one.stage === i)
    const first = busy[0]
    if (first) {
      const spin = '◐◓◑◒'[Math.floor(tick) % 4]
      const more = busy.length > 1 ? ` ×${busy.length}` : ''
      canvas.put(x + 1, y + 2, ` ${spin} ${first.type}`.slice(0, box - 3 - more.length) + more + ' ', ORANGE)
    }
  }

  private mascot(canvas: Canvas, mood: Mood, now: number, tick: number): void {
    const { stage, from, movedAt } = this.log.data
    const { width, box, isList } = this.layout
    // above the current box; beside the current line in the one-column layout
    const [dx, dy] = isList ? [15, -1] : [Math.max(0, Math.floor(box / 2) - 4), -3]
    let [x, y] = this.origin(mood === 'done' ? from : stage)
    x += dx
    y += dy
    const [colour] = LOOK[mood]
    let pose = DANCE[Math.floor(tick / 2) % DANCE.length] ?? STAND
    let extra = '♪♫'[Math.floor(tick / 4) % 2] ?? ''
    if (mood === 'waiting') [pose, extra] = [Math.floor(tick / 3) % 2 ? ARMS : STAND, '?']
    if (mood === 'delegating') [pose, extra] = [Math.floor(tick / 2) % 2 ? ARMS : STAND, '⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏'[tick % 10] ?? '⠋']
    if (mood === 'stuck') {
      ;[pose, extra] = [STAND, '!']
      x += (Math.floor(tick / 2) % 3) - 1
    }
    if (mood === 'done') [pose, extra] = [ARMS, '✓']
    if (mood === 'finished') [pose, extra] = [STAND, '✓']
    if (mood === 'walking') {
      const [ax, ay] = this.origin(from)
      const [bx, by] = this.origin(stage)
      const progress = Math.min(1, (now - movedAt - 800) / 1500)
      x = Math.round(ax + dx + (bx - ax) * progress)
      y = Math.round(ay + dy + (by - ay) * progress)
      ;[pose, extra] = [WALK[tick % 2] ?? STAND, '']
    }
    if (mood === 'party') {
      for (let n = 0; n < 26; n++)
        canvas.put(
          (n * 17 + tick) % width,
          (n * 7 + Math.floor(tick / 2)) % AGENTS_Y,
          '✦✧*·'[n % 4] ?? '*',
          [ORANGE, YELLOW, GREEN, BLUE][n % 4],
        )
    }
    if (mood === 'asleep') [pose, extra] = [STAND, ['z', 'z z', 'z z Z'][Math.floor(tick / 6) % 3] ?? 'z']
    const isLooking = stage === NAMES.indexOf('Test loop') && (mood === 'working' || mood === 'stuck')
    // trimmed and solid, so arrows do not show between his legs
    pose.forEach((line, n) => canvas.put(x + line.length - line.trimStart().length, y + n, line.trim(), colour))
    if (isLooking) this.glass(canvas, x + 10, y, tick)
    else canvas.put(x + 10, y, extra, colour, false)
  }

  /** Swept to and fro while testing. */
  private glass(canvas: Canvas, x: number, y: number, tick: number): void {
    const sweep = [0, 1, 2, 1][Math.floor(tick / 3) % 4] ?? 0
    canvas.put(x + sweep + 1, y, '╭─╮', WHITE)
    canvas.put(x + sweep + 1, y + 1, '╰─╯', WHITE)
    canvas.put(x + sweep, y + 2, '╱', AMBER)
  }

  /** Mini mascots: running agents, and finished ones for a short while. */
  private agents(canvas: Canvas, now: number, tick: number): void {
    const running = this.log.running()
    const recent = this.log.data.agents.filter(
      one => one.status !== 'running' && now - (one.endedAt ?? 0) < FADE_MS,
    )
    const slot = 15
    const room = Math.max(1, Math.min(SHOWN, Math.floor((this.layout.width - 1) / slot)))
    const shown: AgentRun[] = [...running, ...recent].slice(0, room)
    const top = AGENTS_Y
    const hidden = running.length + recent.length - shown.length
    const title = `AGENTS  ${running.length} running${hidden > 0 ? `  +${hidden} more` : ''}`
    canvas.put(1, top, title, running.length ? ORANGE : GREY)
    if (!shown.length) return
    const home = 1 + Math.floor((slot * (shown.length - 1)) / 2)
    canvas.put(1 + 3, top + 1, '─'.repeat(Math.max(0, (shown.length - 1) * slot + 1)), DIM)
    shown.forEach((run, n) => {
      // released from the middle, then walks out to its own place
      const out = Math.min(1, (now - run.startedAt) / 1000)
      const x = Math.round(home + (1 + n * slot - home) * out)
      const colour =
        run.status === 'running' ? (run.type === 'debugger' ? RED : ORANGE)
        : run.status === 'completed' ? GREEN : run.status === 'failed' ? RED : GREY
      const pose = run.status === 'running' ? (MINI[Math.floor(tick / 3 + n) % 2] ?? MINI[0]!) : MINI[0]!
      canvas.put(1 + n * slot + 3, top + 1, '┬', DIM)
      canvas.put(x + 1, top + 2, pose[0], colour)
      canvas.put(x + 1, top + 3, pose[1], colour)
      canvas.put(1 + n * slot, top + 4, run.type.slice(0, slot - 1), WHITE)
      canvas.put(1 + n * slot, top + 5, run.description.slice(0, slot - 1), GREY)
      const seconds = Math.max(0, Math.round(((run.endedAt ?? now) - run.startedAt) / 1000))
      const clock = seconds < 90 ? `${seconds}s` : `${Math.round(seconds / 60)}m`
      canvas.put(1 + n * slot, top + 6, `${run.status === 'running' ? '' : run.status + ' '}${clock}`.slice(0, slot - 1), colour)
    })
    const latest = this.log.data.events.slice(-2)
    latest.forEach((event, n) => canvas.put(1, top + 8 + n, `› ${event.what}`.slice(0, this.layout.width - 2), GREY))
  }
}
