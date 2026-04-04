import { getLlmClient } from '../../llm-client.js'
import { createLogger } from '../../logger.js'

const log = createLogger('social-parser')

export interface DeploymentParameters {
  symbol: string | null
  name: string | null
  description: string | null
  imageUrl: string | null
  isDeploymentIntent: boolean
  confidence: number
}

/**
 * High-precision extraction of token deployment parameters from social media text.
 * Uses an LLM to resolve ambiguities that traditional regex fails to capture.
 */
export async function extractDeploymentParameters(text: string): Promise<DeploymentParameters | null> {
  const client = getLlmClient()
  
  try {
    const response = await client.chat.completions.create({
      model: 'openai/gpt-4o-mini',
      messages: [
        {
          role: 'system',
          content: `You are a specialized parser for crypto token deployment requests.
TICKER EXTRACTION RULES:
- Identify the explicit ticker intended for deployment.
- PRIORITY 1: A string prefixed with '$' (e.g., '$FAST').
- PRIORITY 2: A capitalized string (3-6 chars) that follows "deploy", "launch", or "ticker is".
- EXCLUDE: Generic words like "BASE", "SOL", "PUMP", or "@clanker".
- IF MULTIPLE TICKERS: Select the one explicitly associated with the "deploy" command.

Output JSON format:
{
  "symbol": "TICKER", (string or null)
  "name": "Token Name", (string or null)
  "description": "Short catchy description", (string or null)
  "imageUrl": "https://...", (string or null)
  "isDeploymentIntent": true/false, (boolean)
  "confidence": 0-1 (number)
}

Rules:
1. Symbol should be uppercase, no $.
2. If the user mentions multiple tokens, pick the one they are asking to "deploy".
3. "isDeploymentIntent" is true only if they are asking a bot (like @bankrbot or @clanker) to create a new token.
4. "imageUrl" must be a direct link to an image if found in the text.
5. If no clear intent, isDeploymentIntent should be false.`
        },
        {
          role: 'user',
          content: text
        }
      ],
      response_format: { type: 'json_object' },
      temperature: 0.1,
    })

    const content = response.choices[0]?.message?.content
    if (!content) return null

    const parsed = JSON.parse(content) as DeploymentParameters
    return {
      symbol: parsed.symbol?.toUpperCase() || null,
      name: parsed.name || null,
      description: parsed.description || null,
      imageUrl: parsed.imageUrl || null,
      isDeploymentIntent: !!parsed.isDeploymentIntent,
      confidence: parsed.confidence || 0
    }
  } catch (err) {
    log.error({ err, text }, 'Failed to parse social signal with LLM')
    return null
  }
}

/**
 * Batch version of the parser to save latency/costs during RSS polling.
 */
export async function batchExtractDeploymentParameters(texts: string[]): Promise<(DeploymentParameters | null)[]> {
  if (texts.length === 0) return []
  if (texts.length === 1 && texts[0]) {
    const result = await extractDeploymentParameters(texts[0])
    return [result]
  }

  const client = getLlmClient()
  
  try {
    const response = await client.chat.completions.create({
      model: 'openai/gpt-4o-mini',
      messages: [
        {
          role: 'system',
          content: `Extract deployment parameters for multiple social posts.
Return as a JSON object with a "results" array. Every index must match the input index.

Structure:
{
  "results": [
    { 
      "symbol": "...", 
      "name": "...", 
      "description": "...", 
      "imageUrl": "...", 
      "isDeploymentIntent": boolean, 
      "confidence": number 
    },
    ...
  ]
}`
        },
        {
          role: 'user',
          content: JSON.stringify(texts)
        }
      ],
      response_format: { type: 'json_object' },
      temperature: 0.1,
    })

    const content = response.choices[0]?.message?.content
    if (!content) return texts.map(() => null)

    const parsed = JSON.parse(content) as { results: (DeploymentParameters | null)[] }
    return parsed.results.map(r => r ? {
      ...r,
      symbol: r.symbol?.toUpperCase() || null,
    } : null)
  } catch (err) {
    log.error({ err }, 'Failed to batch parse social signals')
    return texts.map(() => null)
  }
}
