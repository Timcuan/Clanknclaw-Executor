// src/tools/definitions.test.ts
import { describe, it, expect } from 'vitest'
import { SCREENER_TOOLS, MANAGER_TOOLS, GENERAL_TOOLS } from './definitions.js'

describe('tool definitions', () => {
  it('all tools have required fields', () => {
    const all = [...SCREENER_TOOLS, ...MANAGER_TOOLS, ...GENERAL_TOOLS]
    for (const tool of all) {
      expect(tool.type).toBe('function')
      expect(tool.function.name).toBeTruthy()
      expect(tool.function.description.length).toBeGreaterThan(10)
      expect(tool.function.parameters.type).toBe('object')
    }
  })

  it('SCREENER_TOOLS includes fetch_trending_tokens and deploy_token', () => {
    const names = SCREENER_TOOLS.map((t) => t.function.name)
    expect(names).toContain('fetch_trending_tokens')
    expect(names).toContain('deploy_token')
  })

  it('deploy_token and notify_telegram descriptions enforce complete non-placeholder payloads', () => {
    const deploy = [...SCREENER_TOOLS, ...GENERAL_TOOLS].find((tool) => tool.function.name === 'deploy_token')
    const notify = GENERAL_TOOLS.find((tool) => tool.function.name === 'notify_telegram')

    expect(deploy?.function.description).toContain('one complete JSON object')
    expect(deploy?.function.description).toContain('example.com')
    expect(notify?.function.description).toContain('non-empty string')
  })

  it('MANAGER_TOOLS includes claim_rewards and record_lesson', () => {
    const names = MANAGER_TOOLS.map((t) => t.function.name)
    expect(names).toContain('claim_rewards')
    expect(names).toContain('record_lesson')
  })

  it('GENERAL_TOOLS includes wallet config tools for chat control', () => {
    const names = GENERAL_TOOLS.map((t) => t.function.name)
    expect(names).toContain('get_wallet_config')
    expect(names).toContain('set_wallet_config')
    expect(names).toContain('get_deploy_preferences')
    expect(names).toContain('set_deploy_preferences')
    expect(names).toContain('get_source_health')
    expect(names).toContain('get_market_intelligence')
    expect(names).toContain('get_base_flow')
    expect(names).toContain('get_copycat_candidates')
    expect(names).toContain('get_agent_control')
    expect(names).toContain('set_agent_control')
  })

  it('no duplicate tool names across all sets', () => {
    const names = [...SCREENER_TOOLS, ...MANAGER_TOOLS, ...GENERAL_TOOLS].map(
      (t) => t.function.name,
    )
    const unique = new Set(names)
    expect(unique.size).toBe(names.length)
  })
})
