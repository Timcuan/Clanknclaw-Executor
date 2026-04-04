import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

export async function handleGetLogs(url: URL): Promise<Response> {
  const n = Math.min(Number(url.searchParams.get('n') ?? '200'), 500)
  const today = new Date().toISOString().slice(0, 10)
  const logFile = join('logs', `${today}.log`)

  try {
    const raw = await readFile(logFile, 'utf-8')
    const lines = raw.trim().split('\n').filter(Boolean).slice(-n)
    return Response.json({ lines, file: logFile })
  } catch {
    return Response.json({ lines: [], file: logFile })
  }
}
