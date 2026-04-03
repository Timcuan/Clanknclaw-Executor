import * as readline from 'node:readline'

export interface TerminalCommandReader {
  readCommand: () => Promise<string | null>
  dispose: () => void
}

export function createTerminalCommandReader(): TerminalCommandReader {
  const queue: string[] = []
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    terminal: true,
  })

  rl.on('line', (line) => {
    queue.push(line.trim())
  })

  return {
    async readCommand() {
      return queue.shift() ?? null
    },
    dispose() {
      rl.close()
    },
  }
}
