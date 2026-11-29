import type { RequestHandler } from './$types'
import { traceStore } from '#lib/server/traceStore.js'

export const DELETE: RequestHandler = () => {
  const deleted = {
    traces: traceStore.getTraceCount(),
    logs: traceStore.getLogCount(),
    metrics: traceStore.getMetricCount(),
  }

  traceStore.clearLogs()
  traceStore.clearMetrics()
  traceStore.clearTraces()

  return Response.json({
    success: true,
    mode: 'all',
    deleted,
  })
}
