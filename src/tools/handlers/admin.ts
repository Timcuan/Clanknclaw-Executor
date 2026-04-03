import {
  getAgentControlAction,
  getConfigAction,
  getDeployPreferencesAction,
  getEnvAction,
  getWalletConfigAction,
  setAgentControlAction,
  setConfigAction,
  setDeployPreferencesAction,
  setEnvAction,
  setWalletConfigAction,
} from '../../control/actions/admin.js'
import { getNumberArg, getStringArg } from '../tool-utils.js'
import type { ToolHandler } from '../executor.js'

export const adminToolHandlers: Record<string, ToolHandler> = {
  async get_wallet_config() {
    return getWalletConfigAction()
  },

  async set_wallet_config(args) {
    return setWalletConfigAction(args)
  },

  async get_deploy_preferences() {
    return getDeployPreferencesAction()
  },

  async set_deploy_preferences(args) {
    return setDeployPreferencesAction(args)
  },

  async get_agent_control() {
    return getAgentControlAction()
  },

  async set_agent_control(args) {
    const target = getStringArg(args, 'target') ?? 'all'
    const action = getStringArg(args, 'action') ?? ''
    const at = getStringArg(args, 'at')
    const intervalMinutes = getNumberArg(args, 'intervalMinutes')
    return setAgentControlAction({
      target: target as 'screener' | 'manager' | 'all',
      action: action as 'start' | 'stop' | 'pause' | 'resume' | 'run_now' | 'schedule_start' | 'schedule_stop' | 'set_interval',
      ...(at !== undefined ? { at } : {}),
      ...(intervalMinutes !== undefined ? { intervalMinutes } : {}),
    })
  },

  async get_env(args) {
    return getEnvAction(args)
  },

  async set_env(args) {
    return setEnvAction(args)
  },

  async get_config() {
    return getConfigAction()
  },

  async set_config(args) {
    return setConfigAction(args)
  },
}
