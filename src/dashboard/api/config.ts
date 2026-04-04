import { getConfig, saveConfig } from '../../config.js'
import { z } from 'zod'

const PatchConfigSchema = z.object({
  deployment: z.object({
    fees: z.object({
      type: z.enum(['static', 'dynamic']).optional(),
      clankerFeePercent: z.number().min(1).max(10).optional(),
      pairedFeePercent: z.number().min(1).max(10).optional(),
      minFeePercent: z.number().min(1).max(10).optional(),
      maxFeePercent: z.number().min(1).max(10).optional(),
    }).optional(),
    minEthReserve: z.number().min(0).optional(),
    defaultMarketCapEth: z.number().min(0).optional(),
    vanityAddress: z.boolean().optional(),
  }).optional(),
  operations: z.object({
    quietHoursEnabled: z.boolean().optional(),
    quietHoursStart: z.string().regex(/^\d{2}:\d{2}$/).optional(),
    quietHoursEnd: z.string().regex(/^\d{2}:\d{2}$/).optional(),
    morningBriefingEnabled: z.boolean().optional(),
    morningBriefingTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
    notificationLevel: z.enum(['action', 'warning', 'info', 'silent']).optional(),
  }).optional(),
  llm: z.object({
    model: z.string().min(1).optional(),
    fallbackModel: z.string().min(1).optional(),
  }).optional(),
}).strict()

export async function handleGetConfig(): Promise<Response> {
  const config = await getConfig()
  return Response.json(config)
}

export async function handlePatchConfig(req: Request): Promise<Response> {
  let body: unknown
  try {
    body = await req.json()
  } catch {
    return Response.json({ error: 'Invalid JSON' }, { status: 400 })
  }

  const parsed = PatchConfigSchema.safeParse(body)
  if (!parsed.success) {
    return Response.json({ error: parsed.error.flatten() }, { status: 400 })
  }

  const data = parsed.data
  if (data.deployment) await saveConfig('deployment', data.deployment)
  if (data.operations) await saveConfig('operations', data.operations)
  if (data.llm) await saveConfig('llm', data.llm)

  const updated = await getConfig()
  return Response.json(updated)
}
