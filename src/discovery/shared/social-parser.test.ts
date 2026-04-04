import { describe, expect, it, vi, beforeEach } from 'vitest'
import { extractDeploymentParameters, batchExtractDeploymentParameters } from './social-parser.js'

// Mock the getLlmClient to return a controlled OpenAI-like client
const mockChatClient = {
  completions: {
    create: vi.fn(),
  },
}

vi.mock('../../llm-client.js', () => ({
  getLlmClient: vi.fn(() => ({
    chat: mockChatClient,
  })),
}))

import { getLlmClient } from '../../llm-client.js'

describe('social-parser', () => {
  const client = getLlmClient() as any
  const mockCreate = client.chat.completions.create as any

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('extracts deployment parameters correctly from a single post', async () => {
    mockCreate.mockResolvedValue({
      choices: [
        {
          message: {
            content: JSON.stringify({
              symbol: 'SSNC',
              name: 'Super Sonic',
              isDeploymentIntent: true,
              confidence: 0.95
            })
          }
        }
      ]
    })

    const result = await extractDeploymentParameters('hey @bankrbot I need a new token, name it Super Sonic ticker SSNC')
    
    expect(result).toEqual({
      symbol: 'SSNC',
      name: 'Super Sonic',
      isDeploymentIntent: true,
      confidence: 0.95,
      description: null,
      imageUrl: null
    })
  })

  it('handles batch extraction correctly', async () => {
    mockCreate.mockResolvedValue({
      choices: [
        {
          message: {
            content: JSON.stringify({
              results: [
                { symbol: 'PEPE', name: 'Pepe', isDeploymentIntent: true, confidence: 0.9 },
                { symbol: null, name: null, isDeploymentIntent: false, confidence: 0.1 }
              ]
            })
          }
        }
      ]
    })

    const texts = ['launch $PEPE', 'just talking about stuff']
    const results = await batchExtractDeploymentParameters(texts)
    
    expect(results).toHaveLength(2)
    expect(results[0]?.symbol).toBe('PEPE')
    expect(results[1]?.isDeploymentIntent).toBe(false)
  })

  it('gracefully handles LLM failures', async () => {
    mockCreate.mockRejectedValue(new Error('LLM Down'))

    const result = await extractDeploymentParameters('should fail')
    expect(result).toBeNull()
  })
})
