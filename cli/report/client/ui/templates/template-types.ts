/** What a page hands to one of the four templates. */
export type Scope = 'project' | 'harness'

export interface BigNumber {
  value: string
  label: string
  /** one line on how the number is made, shown on hover, focus and tap */
  hint: string
  tone?: 'good' | 'bad' | 'warn'
  /** reads "not measured" in place of the value, never 0 */
  missing?: boolean
  /** the page's one key number, at the hero size */
  size?: 'key'
  /** the letter after the value; only Overview's score has one */
  grade?: string
}

export interface AnswerSpec {
  question: string
  answer: string
  /** one muted line under the answer: what it covers, where that is not plain */
  note?: string
  numbers: BigNumber[]
  hero?: HTMLElement
  more?: { id: string; title: string; body: () => HTMLElement }
  next?: HTMLElement[]
}

export interface StoryItem {
  id: string
  title: string
  meta: string
  tone: 'bad' | 'warn' | 'good' | 'muted' | 'node' | 'accent' | 'plain'
}

/** One tab above a T2 list that narrows it, for example "Not tested yet 7". */
export interface ListFilter {
  id: string
  label: string
  count: number
  href: string
  active: boolean
}

export interface ListStorySpec {
  scope: Scope
  answer: AnswerSpec
  items: StoryItem[]
  /** how many there are in all, where `items` holds only some of them */
  total?: number
  selectedId: string | null
  renderDetail: (id: string, scope: Scope) => HTMLElement
  linkFor: (id: string) => string
  /** tabs above the list; none draws the rail alone */
  filters?: ListFilter[]
  /** what the filter tabs are called, for screen readers */
  filtersLabel?: string
  /** the sentence in place of the story when the list is empty */
  empty?: string
}

export interface BrowseGroup {
  tag: string
  tone: StoryItem['tone']
  items: StoryItem[]
  /** how many there are in all, where `items` holds only some of them */
  total?: number
  /** what the group is remembered by, where two can share a tag */
  key?: string
}

export interface BrowseSpec {
  answer: AnswerSpec
  groups: BrowseGroup[]
  /** rows of a group drawn before "Show the other n", 50 when left out; each click then adds 50 */
  initial?: number
  selectedId: string | null
  renderDetail: (id: string) => HTMLElement
  linkFor: (id: string) => string
  /** draws the groups' items as one flat table: fixed column heads, the page's own rows, no tag headings */
  table?: BrowseTable
  /** controls beside the answer */
  tools?: HTMLElement
  /** the page's own row under a group heading */
  row?: BrowseTable['row']
  /** the page's own heading of a group, in place of dot, tag and count */
  groupHead?: (group: BrowseGroup) => Node[]
  /** a closed group draws its rows when it is first opened, and the groups come 50 at a time */
  lazy?: boolean
}

export interface BrowseColumns {
  element: HTMLElement
  list: HTMLElement
  detail: HTMLElement
  selectedRow: HTMLElement | null
}

export interface BrowseTable {
  head: HTMLElement
  row: (item: StoryItem, selected: boolean, href: string) => HTMLElement
  /** what follows the last row, inside the scrolling list */
  foot?: HTMLElement
}

export interface CompareSide {
  name: string
  numbers: BigNumber[]
  /** a picker shown after the name */
  control?: HTMLElement
  /** one small line under the name */
  sub?: string
}

export interface CompareSpec {
  answer: AnswerSpec
  sides: CompareSide[]
  rows: HTMLElement[]
  /** a control above the side names */
  above?: HTMLElement
  /** a second view, in a column on the right of the sides and rows */
  aside?: HTMLElement
}
