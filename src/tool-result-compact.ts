function truncateString(value: string, maxLength = 240): string {
  return value.length > maxLength ? `${value.slice(0, maxLength)}...` : value
}

function compactValue(value: unknown, depth: number): unknown {
  if (value === null || value === undefined) return value
  if (typeof value === 'string') return truncateString(value)
  if (typeof value === 'number' || typeof value === 'boolean') return value
  if (depth <= 0) return '[truncated]'

  if (Array.isArray(value)) {
    const items = value.slice(0, 4).map((item) => compactValue(item, depth - 1))
    if (value.length > 4) {
      items.push(`... ${value.length - 4} more`)
    }
    return items
  }

  if (typeof value === 'object') {
    const entries = Object.entries(value)
      .filter(([key]) => !['snapshotHistory', 'reasoning_details'].includes(key))
      .slice(0, 16)
      .map(([key, entryValue]) => {
        if (key === 'description' && typeof entryValue === 'string') {
          return [key, truncateString(entryValue, 320)] as const
        }
        if (key === 'socialLinks') {
          return [key, entryValue] as const // Always preserve socials fully
        }
        return [key, compactValue(entryValue, depth - 1)] as const
      })
    const compacted = Object.fromEntries(entries) as Record<string, unknown>
    if (Object.keys(value).length > entries.length) {
      compacted['_truncated'] = true
    }
    return compacted
  }

  return String(value)
}

export function compactToolResult(toolName: string, result: unknown): unknown {
  if (toolName === 'fetch_trending_tokens' || toolName === 'get_base_flow' || toolName === 'get_copycat_candidates') {
    return compactValue(result, 3)
  }
  if (toolName === 'get_market_intelligence') {
    return compactValue(result, 2)
  }
  if (toolName === 'list_deployed_tokens' || toolName === 'check_deploy_history') {
    return compactValue(result, 2)
  }
  return compactValue(result, 3)
}
