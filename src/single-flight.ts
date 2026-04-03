export function createSingleFlight(
  label: string,
  fn: () => Promise<string>,
): () => Promise<string> {
  let inFlight = false

  return async (): Promise<string> => {
    if (inFlight) {
      return `${label} already running`
    }

    inFlight = true
    try {
      return await fn()
    } finally {
      inFlight = false
    }
  }
}
