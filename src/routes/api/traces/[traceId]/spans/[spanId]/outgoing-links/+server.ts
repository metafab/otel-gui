import { setImmediate } from 'node:timers/promises'
import { error } from '@sveltejs/kit'
import type { RequestHandler } from './$types'
import { traceStore } from '#lib/server/traceStore.js'
import type { OutgoingSpanLinkTarget } from '#lib/types.js'

const LOOKUP_BATCH_SIZE = 250

export const GET: RequestHandler = async ({ params }) => {
  const { traceId, spanId } = params
  const trace = traceStore.getTrace(traceId)

  if (!trace) {
    throw error(404, 'Trace not found')
  }

  const span = trace.spans.get(spanId)
  if (!span) {
    throw error(404, 'Span not found')
  }

  const targets: OutgoingSpanLinkTarget[] = []

  for (let index = 0; index < span.links.length; index++) {
    const link = span.links[index]
    const target = traceStore.getTrace(link.traceId)?.spans.get(link.spanId)

    if (target) {
      targets.push({
        traceId: link.traceId,
        spanId: link.spanId,
        name: target.name,
        serviceName:
          typeof target.resource['service.name'] === 'string'
            ? target.resource['service.name']
            : 'unknown',
      })
    }

    if ((index + 1) % LOOKUP_BATCH_SIZE === 0) {
      await setImmediate()
    }
  }

  return Response.json(targets, {
    headers: { 'Cache-Control': 'no-store' },
  })
}
