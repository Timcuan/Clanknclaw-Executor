import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createReadStream } from 'node:fs'
import * as readline from 'node:readline'

export async function logsCli(opts: {
  tail?: boolean
  agent?: string
  date?: string
}): Promise<void> {
  const date = opts.date ?? new Date().toISOString().slice(0, 10)
  const logFile = join('logs', `${date}.log`)

  try {
    if (opts.tail) {
      const stream = createReadStream(logFile, { encoding: 'utf-8' })
      const rl = readline.createInterface({ input: stream })
      rl.on('line', (line) => {
        if (!opts.agent || line.includes(`"agent":"${opts.agent}"`)) {
          try {
            const parsed = JSON.parse(line) as Record<string, unknown>
            console.log(`[${parsed['time']}] [${parsed['level']}] [${parsed['agent']}] ${parsed['msg']}`)
          } catch {
            console.log(line)
          }
        }
      })
      await new Promise((resolve) => rl.on('close', resolve))
    } else {
      const content = await readFile(logFile, 'utf-8')
      const lines = content.split('\n').filter(Boolean)
      for (const line of lines) {
        if (!opts.agent || line.includes(`"agent":"${opts.agent}"`)) {
          try {
            const parsed = JSON.parse(line) as Record<string, unknown>
            console.log(`[${parsed['time']}] [${parsed['level']}] [${parsed['agent']}] ${parsed['msg']}`)
          } catch {
            console.log(line)
          }
        }
      }
    }
  } catch {
    console.error(`No log file found for ${date}`)
  }
}
