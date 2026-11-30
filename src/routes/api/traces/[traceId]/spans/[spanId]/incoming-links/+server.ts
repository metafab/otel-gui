import { setImmediate } from 'node:timers/promises'
import { error } from '@sveltejs/kit'
import type { RequestHandler } from './$types'
import { traceStore } from '#lib/server/traceStore.js'
import type { IncomingSpanLink } from '#lib/types.js'

const SCAN_BATCH_SIZE = 250

export const GET: RequestHandler = async ({ params }) => {
  const { traceId, spanId } = params
  const trace = traceStore.getTrace(traceId)

  if (!trace) {
    throw error(404, 'Trace not found')
  }
  if (!trace.spans.has(spanId)) {
    throw error(404, 'Span not found')
  }

  const incomingLinks: IncomingSpanLink[] = []
  const retainedTraces = traceStore.getTraceList(traceStore.getTraceCount())
  let scannedSpanCount = 0

  for (const retainedTrace of retainedTraces) {
    const sourceTrace = traceStore.getTrace(retainedTrace.traceId)
    if (!sourceTrace) continue

    for (const sourceSpan of sourceTrace.spans.values()) {
      for (const link of sourceSpan.links) {
        if (link.traceId === traceId && link.spanId === spanId) {
          incomingLinks.push({
            source: {
              traceId: sourceSpan.traceId,
              spanId: sourceSpan.spanId,
              name: sourceSpan.name,
              serviceName:
                typeof sourceSpan.resource['service.name'] === 'string'
                  ? sourceSpan.resource['service.name']
                  : 'unknown',
            },
            link,
          })
        }
      }

      scannedSpanCount++
      if (scannedSpanCount % SCAN_BATCH_SIZE === 0) {
        await setImmediate()
      }
    }
  }

  return Response.json(incomingLinks, {
    headers: { 'Cache-Control': 'no-store' },
  })
}
