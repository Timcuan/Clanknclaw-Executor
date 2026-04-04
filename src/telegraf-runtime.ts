import { createLogger } from './logger.js'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

const log = createLogger('telegram-runtime')
const require = createRequire(import.meta.url)

type CallApiFn = (
  method: string,
  payload?: unknown,
  options?: { signal?: AbortSignal },
) => Promise<unknown>

interface ApiClientPrototype {
  callApi: CallApiFn & { __executorWrapped?: boolean }
}

interface ApiClientCtor {
  prototype: ApiClientPrototype
}

export function normalizeTelegramRuntimeError(error: unknown): Error {
  if (error instanceof Error) {
    if (error.message.includes('Attempted to assign to readonly property.')) {
      return new Error(
        'Telegram API request failed while Telegraf was redacting an upstream fetch error. Retrying the request is safe.',
        { cause: error },
      )
    }
    return error
  }

  return new Error(String(error))
}

export function wrapTelegrafApiClient(ApiClient: ApiClientCtor): boolean {
  const current = ApiClient.prototype.callApi
  if (current.__executorWrapped) {
    return false
  }

  const wrapped: CallApiFn & { __executorWrapped?: boolean } = (async function (
    this: unknown,
    method: string,
    payload?: unknown,
    options?: { signal?: AbortSignal },
  ): Promise<unknown> {
    try {
      return await current.call(this, method, payload, options)
    } catch (error) {
      throw normalizeTelegramRuntimeError(error)
    }
  }) as CallApiFn & { __executorWrapped?: boolean }

  wrapped.__executorWrapped = true
  ApiClient.prototype.callApi = wrapped
  return true
}

let telegrafPatched = false

export async function patchTelegrafRuntime(): Promise<void> {
  if (telegrafPatched) {
    return
  }

  let telegrafVersion = 'unknown'
  try {
    const pkg = require('telegraf/package.json') as { version?: string }
    telegrafVersion = pkg.version ?? 'unknown'
  } catch {
    /* ignore */
  }

  try {
    const telegrafRoot = dirname(dirname(require.resolve('telegraf')))
    const clientModulePath = join(telegrafRoot, 'lib/core/network/client.js')
    const clientModule = require(clientModulePath) as { default?: ApiClientCtor }
    const ApiClient = clientModule.default as ApiClientCtor | undefined
    if (ApiClient && wrapTelegrafApiClient(ApiClient)) {
      log.info(`[telegram] Telegraf patched successfully, version: ${telegrafVersion}`)
    }
    telegrafPatched = true
  } catch (err) {
    log.warn(
      { err: normalizeTelegramRuntimeError(err), telegrafVersion },
      'Telegraf internal patch failed — Telegraf may have updated its API client path. Bot will still work but error normalization is disabled.',
    )
  }
}
