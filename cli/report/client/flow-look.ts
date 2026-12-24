import { FlowText } from './words/flow-words'

/** Sizes and choices of one drawing of the flow diagram. */
export class FlowLook {
  readonly className: string = ''
  readonly width: number = 840
  readonly boxX: number = 240
  readonly boxW: number = 280
  readonly boxH: number = 44
  readonly pitch: number = 62
  readonly startY: number = 16
  readonly startH: number = 26
  readonly firstBoxY: number = 60
  readonly endGap: number = 6
  readonly bottom: number = 24
  readonly titleSize: number = 14
  readonly titleY: number = 18
  readonly metaSize: number = 11
  readonly metaY: number = 35
  readonly noteSize: number = 12
  readonly bandSize: number = 13
  readonly pillSize: number = 12
  readonly bandLabelX: number = 12
  readonly laneStart: number = 34
  readonly laneStep: number = 42
  readonly labelGap: number = 5
  readonly charWidth: number = 6.2
  readonly packLanes: boolean = false
  /** the loop's share under its name, beside the band */
  readonly shareUnderBand: boolean = true
  /** numbered circles that match the numbered callouts */
  readonly markers: boolean = true
  /** picked box: a bar on its left, else the box is filled */
  readonly barWhenSelected: boolean = false
  readonly boldBusiest: boolean = false
  readonly backLabel: (count: number) => string = (count) => FlowText.backArrow(count)
  readonly svgStyle: (height: number) => string = () => 'display: block; max-width: 100%; height: auto;'
  readonly svgAttrs: Record<string, string> = {}

  private constructor(changes: Partial<FlowLook>) {
    Object.assign(this, changes)
  }

  /** side-by-side columns (Harness, How it works now) */
  static readonly COMPARE = new FlowLook({})

  /** Work → Flow: larger type, fitted to the height of the window */
  static readonly PAGE = new FlowLook({
    className: 'tm-flow-map',
    width: 740,
    boxX: 180,
    boxW: 370,
    boxH: 50,
    pitch: 70,
    startY: 4,
    firstBoxY: 50,
    bottom: 4,
    titleSize: 16,
    titleY: 21,
    metaSize: 14,
    metaY: 40,
    noteSize: 14,
    bandSize: 15,
    pillSize: 14,
    bandLabelX: 40,
    laneStart: 58,
    laneStep: 70,
    labelGap: 10,
    charWidth: 8,
    packLanes: true,
    shareUnderBand: false,
    markers: false,
    barWhenSelected: true,
    boldBusiest: true,
    backLabel: (count: number) => FlowText.times(count),
    svgStyle: (height: number) => `max-height: ${height}px;`,
    svgAttrs: { preserveAspectRatio: 'xMidYMin meet' },
  })
}
