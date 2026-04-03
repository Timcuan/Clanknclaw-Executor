import ora from 'ora'
import { runScreenerCycle } from '../../agents/screener.js'
import { runManagerCycle } from '../../agents/manager.js'

export async function runCli(agent: string): Promise<void> {
  if (agent !== 'screener' && agent !== 'manager') {
    console.error(`Unknown agent: ${agent}. Use: screener | manager`)
    process.exit(2)
  }

  const spinner = ora(`Running ${agent} cycle...`).start()
  try {
    const result = agent === 'screener' ? await runScreenerCycle() : await runManagerCycle()
    spinner.succeed(`${agent} cycle complete`)
    console.log(result)
  } catch (err) {
    spinner.fail(`${agent} cycle failed: ${String(err)}`)
    process.exit(1)
  }
}
