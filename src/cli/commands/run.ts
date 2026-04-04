import ora from 'ora'
import { runScreenerCycle } from '../../agents/screener.js'
import { runManagerCycle } from '../../agents/manager.js'

export async function runCli(agent: string, opts: { timeoutMinutes?: number } = {}): Promise<void> {
  if (agent !== 'screener' && agent !== 'manager') {
    console.error(`Unknown agent: ${agent}. Use: screener | manager`)
    process.exit(2)
  }

  const timeoutMs = (opts.timeoutMinutes ?? 5) * 60_000

  const spinner = ora(`Running ${agent} cycle (timeout: ${opts.timeoutMinutes ?? 5}min)...`).start()

  const timeoutPromise = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error(`Agent run timed out after ${opts.timeoutMinutes ?? 5} minutes`)), timeoutMs)
  )

  try {
    const runPromise = agent === 'screener' ? runScreenerCycle() : runManagerCycle()
    const result = await Promise.race([runPromise, timeoutPromise])
    spinner.succeed(`${agent} cycle complete`)
    console.log(result)
  } catch (err) {
    spinner.fail(`${agent} cycle failed: ${String(err)}`)
    process.exit(1)
  }
}
