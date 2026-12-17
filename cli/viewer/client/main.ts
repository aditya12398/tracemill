import { EventCodec, type Packed } from './event-codec'
import { Shell, type ShellData } from './shell'

interface Embedded extends Omit<ShellData, 'events' | 'other'> {
  events: Packed
  other?: { caseName: string; events: Packed }
}

const packed = JSON.parse(document.getElementById('data')!.textContent ?? '') as Embedded
const data: ShellData = {
  ...packed,
  events: EventCodec.decode(packed.events),
  other: packed.other && { caseName: packed.other.caseName, events: EventCodec.decode(packed.other.events) },
}
// a reader who opens the page starts at the overview; a link to a tab keeps its tab
if (typeof location !== 'undefined' && location.hash === '') history.replaceState(null, '', '#overview')
Shell.render(document.getElementById('app') as HTMLElement, data)
