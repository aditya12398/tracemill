import { EventCodec, type Packed } from './event-codec'
import { Shell, type ShellData } from './shell'

interface Embedded extends Omit<ShellData, 'events'> {
  events: Packed
}

const packed = JSON.parse(document.getElementById('data')!.textContent ?? '') as Embedded
const data: ShellData = { ...packed, events: EventCodec.decode(packed.events) }
Shell.render(document.getElementById('app') as HTMLElement, data)
