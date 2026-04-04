import ora from 'ora'
import { runScreenerCycle } from '../../agents/screener.js'
import { runManagerCycle } from '../../agents/manager.js'

export async function runCli(agent: string, opts: { timeoutMinutes?: number } = {}): Promise<void> {
  if (agent !== 'screener' && agent !== 'manager') {
    console.error(`Unknown agent: ${agent}. Use: screener | manager`)
    process.exit(2)
  }

  const timeoutMinutes = opts.timeoutMinutes ?? 30
  const timeoutMs = timeoutMinutes * 60_000

  const spinner = ora(`Running ${agent} cycle (timeout: ${timeoutMinutes}min)...`).start()

  const timeoutPromise = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error(`Run timed out after ${timeoutMinutes} minutes`)), timeoutMs)
  )

  try {
    const runPromise = agent === 'screener' ? runScreenerCycle() : runManagerCycle()
    const result = await Promise.race([runPromise, timeoutPromise])
    spinner.succeed(`${agent} cycle complete`)
    console.log(result)
  } catch (err) {
    if (err instanceof Error && err.message.includes('timed out')) {
      spinner.fail(`[run] ${err.message}`)
      process.exit(1)
    }
    spinner.fail(`${agent} cycle failed: ${String(err)}`)
    process.exit(1)
  }
}
