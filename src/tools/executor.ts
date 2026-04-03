import { createLogger } from '../logger.js'
import { adminToolHandlers } from './handlers/admin.js'
import { deployToolHandlers } from './handlers/deploy.js'
import { intelToolHandlers } from './handlers/intel.js'
import { assertRewardSafety } from './tool-utils.js'

const log = createLogger('executor')

export type ToolHandler = (args: Record<string, unknown>) => Promise<unknown>

const TOOL_HANDLERS: Record<string, ToolHandler> = {
  ...intelToolHandlers,
  ...deployToolHandlers,
  ...adminToolHandlers,
}

export { assertRewardSafety }

export async function executeTool(name: string, args: Record<string, unknown>): Promise<unknown> {
  log.debug({ tool: name, args }, 'Executing tool')
  const handler = TOOL_HANDLERS[name]
  if (!handler) {
    throw new Error(`Unknown tool: ${name}`)
  }
  return handler(args)
}
