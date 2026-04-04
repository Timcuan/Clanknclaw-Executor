import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import {
  getAgentControlStatus,
  refreshOperationalAutomation,
  setAgentControl,
  type AgentControlAction,
  type AgentControlTarget,
} from '../../agent-control.js'
import { getConfig, saveConfig } from '../../config.js'
import { getCanonicalOurWallet, getSignerWallet } from '../../wallet.js'
import {
  assertValidPercent,
  getNumberArg,
  getStringArg,
  isValidAddress,
  isValidPrivateKey,
  isValidTimeOfDay,
} from '../../tools/tool-utils.js'
import { createLogger } from '../../logger.js'

const log = createLogger('admin')

type ToolArgs = Record<string, unknown>

export async function getWalletConfigAction() {
  const config = await getConfig()
  const canonicalWallet = getCanonicalOurWallet()
  return {
    signerWallet: getSignerWallet(),
    signerPrivateKeyConfigured: typeof config.walletOverrides.signerPrivateKey === 'string',
    canonicalWallet,
    tokenAdmin: config.walletOverrides.tokenAdmin ?? canonicalWallet,
    feeRecipient: config.walletOverrides.feeRecipient ?? canonicalWallet,
    overrides: config.walletOverrides,
  }
}

export async function setWalletConfigAction(args: ToolArgs) {
  const config = await getConfig()
  if (args['resetToDefault'] === true) {
    await saveConfig('walletOverrides', {})
    const canonicalWallet = getCanonicalOurWallet()
    return {
      success: true,
      signerWallet: getSignerWallet(),
      canonicalWallet,
      tokenAdmin: canonicalWallet,
      feeRecipient: canonicalWallet,
    }
  }

  const nextOverrides: Record<string, unknown> = { ...config.walletOverrides }
  let hasUpdate = false
  const signerPrivateKey = args['signerPrivateKey']
  const tokenAdmin = args['tokenAdmin']
  const feeRecipient = args['feeRecipient']

  if (typeof signerPrivateKey === 'string' && signerPrivateKey.length > 0) {
    if (!isValidPrivateKey(signerPrivateKey)) throw new Error('Invalid signerPrivateKey')
    nextOverrides['signerPrivateKey'] = signerPrivateKey
    hasUpdate = true
  }
  if (typeof tokenAdmin === 'string' && tokenAdmin.length > 0) {
    if (!isValidAddress(tokenAdmin)) throw new Error(`Invalid tokenAdmin address: ${tokenAdmin}`)
    nextOverrides['tokenAdmin'] = tokenAdmin
    hasUpdate = true
  }
  if (typeof feeRecipient === 'string' && feeRecipient.length > 0) {
    if (!isValidAddress(feeRecipient)) throw new Error(`Invalid feeRecipient address: ${feeRecipient}`)
    nextOverrides['feeRecipient'] = feeRecipient
    hasUpdate = true
  }
  if (!hasUpdate) {
    throw new Error('set_wallet_config requires signerPrivateKey, tokenAdmin, feeRecipient, or resetToDefault')
  }

  await saveConfig('walletOverrides', nextOverrides)
  const canonicalWallet = getCanonicalOurWallet()

  if (
    typeof nextOverrides['tokenAdmin'] === 'string' &&
    nextOverrides['tokenAdmin'].toLowerCase() !== canonicalWallet.toLowerCase()
  ) {
    log.warn(
      { tokenAdmin: nextOverrides['tokenAdmin'], canonicalWallet },
      'tokenAdmin set to a different address — future tokens deployed with this admin will not support metadata updates from our wallet',
    )
  }
  return {
    success: true,
    signerWallet: getSignerWallet(),
    canonicalWallet,
    signerPrivateKeyConfigured: typeof nextOverrides['signerPrivateKey'] === 'string',
    tokenAdmin: (nextOverrides['tokenAdmin'] as string | undefined) ?? canonicalWallet,
    feeRecipient: (nextOverrides['feeRecipient'] as string | undefined) ?? canonicalWallet,
  }
}

export async function resetDeployerPrivateKeyAction() {
  const config = await getConfig()
  const nextOverrides: Record<string, unknown> = { ...config.walletOverrides }
  delete nextOverrides['signerPrivateKey']
  await saveConfig('walletOverrides', nextOverrides)
  return getWalletConfigAction()
}

export async function resetWalletConfigAction() {
  await saveConfig('walletOverrides', {})
  return getWalletConfigAction()
}

export async function getDeployPreferencesAction() {
  const config = await getConfig()
  const canonicalWallet = getCanonicalOurWallet()
  return {
    signerWallet: getSignerWallet(),
    signerPrivateKeyConfigured: typeof config.walletOverrides.signerPrivateKey === 'string',
    canonicalWallet,
    tokenAdmin: config.walletOverrides.tokenAdmin ?? canonicalWallet,
    feeRecipient: config.walletOverrides.feeRecipient ?? canonicalWallet,
    deployment: config.deployment,
    operations: config.operations,
  }
}

export async function setDeployPreferencesAction(args: ToolArgs) {
  const config = await getConfig()
  const nextWalletOverrides: Record<string, unknown> = { ...config.walletOverrides }
  const nextDeployment: Record<string, unknown> = { ...config.deployment, fees: { ...config.deployment.fees } }
  const nextOperations: Record<string, unknown> = { ...config.operations }
  let walletTouched = false
  let deploymentTouched = false
  let operationsTouched = false

  const signerPrivateKey = args['signerPrivateKey']
  if (typeof signerPrivateKey === 'string' && signerPrivateKey.length > 0) {
    if (!isValidPrivateKey(signerPrivateKey)) throw new Error('Invalid signerPrivateKey')
    nextWalletOverrides['signerPrivateKey'] = signerPrivateKey
    walletTouched = true
  }
  const tokenAdmin = args['tokenAdmin']
  if (typeof tokenAdmin === 'string' && tokenAdmin.length > 0) {
    if (!isValidAddress(tokenAdmin)) throw new Error(`Invalid tokenAdmin address: ${tokenAdmin}`)
    nextWalletOverrides['tokenAdmin'] = tokenAdmin
    walletTouched = true
  }
  const feeRecipient = args['feeRecipient']
  if (typeof feeRecipient === 'string' && feeRecipient.length > 0) {
    if (!isValidAddress(feeRecipient)) throw new Error(`Invalid feeRecipient address: ${feeRecipient}`)
    nextWalletOverrides['feeRecipient'] = feeRecipient
    walletTouched = true
  }

  const feeType = getStringArg(args, 'feeType')
  if (feeType !== undefined) {
    if (feeType !== 'static' && feeType !== 'dynamic') throw new Error(`Unsupported feeType: ${feeType}`)
    nextDeployment['fees'] =
      feeType === 'static'
        ? { type: 'static', clankerFeePercent: 10, pairedFeePercent: 10 }
        : { type: 'dynamic', minFeePercent: 1, maxFeePercent: 5 }
    deploymentTouched = true
  }

  const clankerFeePercent = getNumberArg(args, 'clankerFeePercent')
  if (clankerFeePercent !== undefined) {
    assertValidPercent(clankerFeePercent, 'clankerFeePercent')
    ;(nextDeployment['fees'] as Record<string, unknown>)['clankerFeePercent'] = clankerFeePercent
    deploymentTouched = true
  }
  const pairedFeePercent = getNumberArg(args, 'pairedFeePercent')
  if (pairedFeePercent !== undefined) {
    assertValidPercent(pairedFeePercent, 'pairedFeePercent')
    ;(nextDeployment['fees'] as Record<string, unknown>)['pairedFeePercent'] = pairedFeePercent
    deploymentTouched = true
  }
  const minFeePercent = getNumberArg(args, 'minFeePercent')
  if (minFeePercent !== undefined) {
    assertValidPercent(minFeePercent, 'minFeePercent', 1, 10)
    ;(nextDeployment['fees'] as Record<string, unknown>)['minFeePercent'] = minFeePercent
    deploymentTouched = true
  }
  const maxFeePercent = getNumberArg(args, 'maxFeePercent')
  if (maxFeePercent !== undefined) {
    assertValidPercent(maxFeePercent, 'maxFeePercent', 1, 10)
    ;(nextDeployment['fees'] as Record<string, unknown>)['maxFeePercent'] = maxFeePercent
    deploymentTouched = true
  }
  const minEthReserve = getNumberArg(args, 'minEthReserve')
  if (minEthReserve !== undefined) {
    nextDeployment['minEthReserve'] = minEthReserve
    deploymentTouched = true
  }
  const defaultMarketCapEth = getNumberArg(args, 'defaultMarketCapEth') ?? getNumberArg(args, 'defaultMarketCap')
  if (defaultMarketCapEth !== undefined) {
    nextDeployment['defaultMarketCapEth'] = defaultMarketCapEth
    deploymentTouched = true
  }
  if (typeof args['vanityAddress'] === 'boolean') {
    nextDeployment['vanityAddress'] = args['vanityAddress']
    deploymentTouched = true
  }
  if (typeof args['quietHoursEnabled'] === 'boolean') {
    nextOperations['quietHoursEnabled'] = args['quietHoursEnabled']
    operationsTouched = true
  }
  const quietHoursStart = getStringArg(args, 'quietHoursStart')
  if (quietHoursStart !== undefined) {
    if (!isValidTimeOfDay(quietHoursStart)) throw new Error(`Invalid quietHoursStart: ${quietHoursStart}`)
    nextOperations['quietHoursStart'] = quietHoursStart
    operationsTouched = true
  }
  const quietHoursEnd = getStringArg(args, 'quietHoursEnd')
  if (quietHoursEnd !== undefined) {
    if (!isValidTimeOfDay(quietHoursEnd)) throw new Error(`Invalid quietHoursEnd: ${quietHoursEnd}`)
    nextOperations['quietHoursEnd'] = quietHoursEnd
    operationsTouched = true
  }
  if (typeof args['morningBriefingEnabled'] === 'boolean') {
    nextOperations['morningBriefingEnabled'] = args['morningBriefingEnabled']
    operationsTouched = true
  }
  const morningBriefingTime = getStringArg(args, 'morningBriefingTime')
  if (morningBriefingTime !== undefined) {
    if (!isValidTimeOfDay(morningBriefingTime)) throw new Error(`Invalid morningBriefingTime: ${morningBriefingTime}`)
    nextOperations['morningBriefingTime'] = morningBriefingTime
    operationsTouched = true
  }
  if (!walletTouched && !deploymentTouched && !operationsTouched) {
    throw new Error('set_deploy_preferences requires at least one preference field')
  }

  if (walletTouched) await saveConfig('walletOverrides', nextWalletOverrides)
  if (deploymentTouched) await saveConfig('deployment', nextDeployment)
  if (operationsTouched) {
    await saveConfig('operations', nextOperations)
    await refreshOperationalAutomation()
  }

  return getDeployPreferencesAction()
}

export async function setStaticFeesAction(clankerFeePercent: number, pairedFeePercent: number) {
  return setDeployPreferencesAction({
    feeType: 'static',
    clankerFeePercent,
    pairedFeePercent,
  })
}

export async function setDynamicFeesAction(minFeePercent: number, maxFeePercent: number) {
  return setDeployPreferencesAction({
    feeType: 'dynamic',
    minFeePercent,
    maxFeePercent,
  })
}

export async function setQuietHoursAction(input: { enabled: false } | { enabled: true; start: string; end: string }) {
  if (!input.enabled) {
    return setDeployPreferencesAction({
      quietHoursEnabled: false,
    })
  }
  return setDeployPreferencesAction({
    quietHoursEnabled: true,
    quietHoursStart: input.start,
    quietHoursEnd: input.end,
  })
}

export async function setMorningBriefingAction(input: { enabled: false } | { enabled: true; time: string }) {
  if (!input.enabled) {
    return setDeployPreferencesAction({
      morningBriefingEnabled: false,
    })
  }
  return setDeployPreferencesAction({
    morningBriefingEnabled: true,
    morningBriefingTime: input.time,
  })
}

export function getAgentControlAction() {
  return getAgentControlStatus()
}

type AgentControlInput = {
  target: AgentControlTarget
  action: AgentControlAction
  at?: string
  intervalMinutes?: number
}

export async function setAgentControlAction(input: AgentControlInput) {
  return setAgentControl(input)
}

export async function getEnvAction(args: ToolArgs) {
  const showSecrets = args['showSecrets'] === true
  if (!existsSync('.env')) return { error: '.env file not found' }

  const content = readFileSync('.env', 'utf-8')
  const env: Record<string, string> = {}
  for (const line of content.split('\n')) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const [key, ...vals] = trimmed.split('=')
    if (!key) continue
    const envKey = key.trim()
    let value = vals.join('=').trim()
    if (
      !showSecrets &&
      (envKey.includes('KEY') ||
        envKey.includes('SECRET') ||
        envKey.includes('PASSWORD') ||
        envKey.includes('PRIVATE') ||
        envKey.includes('TOKEN') ||
        envKey.includes('JWT'))
    ) {
      value = '********'
    }
    env[envKey] = value
  }
  return env
}

export async function setEnvAction(args: ToolArgs) {
  const key = getStringArg(args, 'key')
  const value = getStringArg(args, 'value')
  if (!key || value === undefined) throw new Error('key and value are required')

  const content = existsSync('.env') ? readFileSync('.env', 'utf-8') : ''
  const lines = content.split('\n')
  const envKeyPrefix = `${key}=`
  let found = false
  const nextLines = lines.map((line) => {
    if (line.trim().startsWith(envKeyPrefix)) {
      found = true
      return `${key}=${value}`
    }
    return line
  })
  if (!found) nextLines.push(`${key}=${value}`)
  writeFileSync('.env', nextLines.join('\n'), 'utf-8')
  return { success: true, key, value: 'Updated (Values masked in logs)' }
}

export async function getConfigAction() {
  return getConfig()
}

export async function setConfigAction(args: ToolArgs) {
  const sections = ['management', 'operations', 'llm'] as const
  const updatedSections: string[] = []
  for (const section of sections) {
    const data = args[section]
    if (data && typeof data === 'object') {
      const current = await getConfig()
      const next = { ...(current[section] as object), ...data }
      await saveConfig(section, next)
      updatedSections.push(section)
    }
  }
  if (updatedSections.length === 0) {
    throw new Error('set_config requires at least one runtime section (management, operations, llm)')
  }
  return { success: true, updatedSections, config: await getConfig() }
}

export async function setNotificationLevelAction(level: 'action' | 'warning' | 'info' | 'silent') {
  return setConfigAction({
    operations: {
      notificationLevel: level,
    },
  })
}
