import { readFile, writeFile } from 'node:fs/promises'
import { loadConfig, validateEnv } from '../../config.js'
import { RuntimeOverridesSchema, assertRuntimeOverrideKey } from '../../config/runtime-overrides.js'
import chalk from 'chalk'

export async function configShowCli(globalOpts: { json?: boolean }): Promise<void> {
  const config = await loadConfig()
  console.log(JSON.stringify(config, null, 2))
}

export async function configSetCli(key: string, value: string): Promise<void> {
  assertRuntimeOverrideKey(key)
  const raw = await readFile('user-config.json', 'utf-8').catch(() => '{}')
  const config = JSON.parse(raw) as Record<string, unknown>

  const parts = key.split('.')
  let obj = config
  for (let i = 0; i < parts.length - 1; i++) {
    const part = parts[i]!
    if (typeof obj[part] !== 'object') obj[part] = {}
    obj = obj[part] as Record<string, unknown>
  }
  const lastKey = parts[parts.length - 1]!
  const parsedValue = !isNaN(Number(value)) ? Number(value) : value === 'true' ? true : value === 'false' ? false : value
  obj[lastKey] = parsedValue

  const validated = RuntimeOverridesSchema.safeParse(config)
  if (!validated.success) {
    throw new Error(`Invalid runtime override config: ${validated.error.message}`)
  }

  await writeFile('user-config.json', JSON.stringify(validated.data, null, 2))
  console.log(`✓ Set ${key} = ${String(parsedValue)}`)
}

export async function configValidateCli(): Promise<void> {
  let ok = true

  try {
    validateEnv(process.env as Record<string, string | undefined>)
    console.log(chalk.green('✓ All required env vars present'))
  } catch (err) {
    console.error(chalk.red('✗ Env var error:'), String(err))
    ok = false
  }

  try {
    await loadConfig()
    console.log(chalk.green('✓ user-config.json valid'))
  } catch (err) {
    console.error(chalk.red('✗ Config error:'), String(err))
    ok = false
  }

  if (!ok) process.exit(2)
}
