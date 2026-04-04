interface SingleFlightOptions {
  timeoutMs?: number
}

export function createSingleFlight<T = unknown>(opts: SingleFlightOptions = {}) {
  const { timeoutMs = 60_000 } = opts
  let inFlight = false

  return async function run(fn: () => Promise<T>): Promise<T> {
    if (inFlight) {
      return Promise.reject(new Error('Single flight: already in progress'))
    }
    inFlight = true
    try {
      const timeout = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error(`Single flight timeout after ${timeoutMs}ms`)), timeoutMs)
      )
      return await Promise.race([fn(), timeout])
    } finally {
      inFlight = false
    }
  }
}
