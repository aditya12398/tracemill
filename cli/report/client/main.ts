import { EventCodec, type Packed } from '../../viewer/client/event-codec'
import type { ReportData } from '../report-data'
import { DefaultPages } from './default-pages'
import { ReportShell } from './report-shell'

interface EmbeddedReport extends Omit<ReportData, 'events' | 'other'> {
  events: Packed
  other?: { caseName: string; events: Packed }
}

const raw = document.getElementById('data')?.textContent ?? '{}'
const packed = JSON.parse(raw) as EmbeddedReport
const data: ReportData = {
  ...packed,
  events: EventCodec.decode(packed.events),
  other: packed.other ? { caseName: packed.other.caseName, events: EventCodec.decode(packed.other.events) } : undefined,
}
if (typeof location !== 'undefined' && location.hash === '') history.replaceState(null, '', '#overview')
ReportShell.render(document.getElementById('app') as HTMLElement, data, DefaultPages.create())
