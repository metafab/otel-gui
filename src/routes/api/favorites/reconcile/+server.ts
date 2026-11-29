import { json } from '@sveltejs/kit'
import { traceStore } from '#lib/server/traceStore.js'
import type { RequestHandler } from './$types'

export const POST: RequestHandler = async ({ request }) => {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return json({ error: 'Invalid JSON' }, { status: 400 })
  }
  if (typeof body !== 'object' || body === null) {
    return json({ error: 'Invalid favorites' }, { status: 400 })
  }
  const traces: unknown = Reflect.get(body, 'traces')
  const logs: unknown = Reflect.get(body, 'logs')
  const metrics: unknown = Reflect.get(body, 'metrics')
  if (
    !Array.isArray(traces) ||
    !Array.isArray(logs) ||
    !Array.isArray(metrics) ||
    ![...traces, ...logs, ...metrics].every((id) => typeof id === 'string')
  ) {
    return json({ error: 'Invalid favorites' }, { status: 400 })
  }
  return json({
    traces: traces.filter((id) => traceStore.getTrace(id) !== undefined),
    logs: logs.filter((id) => traceStore.getLog(id) !== undefined),
    metrics: metrics.filter((id) => traceStore.getMetric(id) !== undefined),
  })
}
