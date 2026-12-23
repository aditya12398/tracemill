/** Words the page templates share. */
export const PAGE_WORDS = {
  notMeasured: 'not measured',
  moreNumbers: 'More numbers',
  moreNumbersLink: 'More numbers ›',
  howMade: (title: string): string => `${title} ›`,
  compared: 'Sides compared',
  filters: 'Filters',
  showOther: (n: number): string => `Show the other ${n.toLocaleString('en-US')} ›`,
  notListed: (n: number): string => `${n.toLocaleString('en-US')} more not listed`,
} as const
