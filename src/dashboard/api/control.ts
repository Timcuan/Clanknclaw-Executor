import { setAgentControl } from '../../agent-control.js'
import { z } from 'zod'

const ControlSchema = z.object({
  target: z.enum(['screener', 'manager', 'all']),
  action: z.enum(['start', 'stop', 'pause', 'resume', 'run_now', 'schedule_start', 'schedule_stop', 'set_interval']),
  at: z.string().optional(),
  intervalMinutes: z.number().min(1).max(1440).optional(),
})

export async function handlePostControl(req: Request): Promise<Response> {
  let body: unknown
  try {
    body = await req.json()
  } catch {
    return Response.json({ error: 'Invalid JSON' }, { status: 400 })
  }

  const parsed = ControlSchema.safeParse(body)
  if (!parsed.success) {
    return Response.json({ error: parsed.error.flatten() }, { status: 400 })
  }

  const { target, action, at, intervalMinutes } = parsed.data
  const input: any = { target, action }
  if (at !== undefined) input.at = at
  if (intervalMinutes !== undefined) input.intervalMinutes = intervalMinutes

  const result = await setAgentControl(input)
  return Response.json(result)
}
