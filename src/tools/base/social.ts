import { TwitterApi } from 'twitter-api-v2'
import { createLogger } from '../../logger.js'
import { SOCIAL_X_SHILL_PROMPT } from '../../prompt.js'
import OpenAI from 'openai'

const log = createLogger('social')

function getTwitterClient() {
  const appKey = process.env['TWITTER_API_KEY']
  const appSecret = process.env['TWITTER_API_SECRET']
  const accessToken = process.env['TWITTER_ACCESS_TOKEN']
  const accessSecret = process.env['TWITTER_ACCESS_SECRET']

  if (!appKey || !appSecret || !accessToken || !accessSecret) {
    log.warn('Twitter API credentials missing. Social features will be simulated.')
    return null
  }

  return new TwitterApi({
    appKey,
    appSecret,
    accessToken,
    accessSecret,
  })
}

function getLlmClient(): OpenAI {
  return new OpenAI({
    baseURL: 'https://openrouter.ai/api/v1',
    apiKey: process.env['OPENROUTER_API_KEY'] ?? '',
    defaultHeaders: { 'HTTP-Referer': 'https://github.com/executor', 'X-Title': 'Executor' },
  })
}

export async function postTweet(text: string, replyToTweetId?: string): Promise<{ success: boolean; tweetId?: string; error?: string }> {
  const client = getTwitterClient()
  
  if (!client) {
    log.info({ text, replyToTweetId }, '[SIMULATION] Posting tweet')
    return { success: true, tweetId: 'sim-123' }
  }

  try {
    const tweet = await client.v2.tweet(text, replyToTweetId ? { reply: { in_reply_to_tweet_id: replyToTweetId } } : undefined)
    log.info({ tweetId: tweet.data.id }, 'Tweet posted successfully')
    return { success: true, tweetId: tweet.data.id }
  } catch (err: unknown) {
    log.error({ err }, 'Failed to post tweet')
    const message = err instanceof Error ? err.message : String(err)
    return { success: false, error: message }
  }
}

export async function generateShillTweet(token: { symbol: string, address: string, name: string }): Promise<string> {
  const client = getLlmClient()
  const clankerLink = `https://clanker.world/clanker/${token.address}`
  
  try {
    const response = await client.chat.completions.create({
      model: 'google/gemini-2.0-flash-001',
      messages: [
        { role: 'system', content: SOCIAL_X_SHILL_PROMPT },
        { role: 'user', content: `Token: ${token.name} ($${token.symbol})\nLink: ${clankerLink}` }
      ],
      temperature: 0.8,
      max_tokens: 150
    })

    return response.choices[0]?.message.content?.trim() || `Just launched $${token.symbol} on Base! Send it. 🚀\n${clankerLink}`
  } catch (err) {
    log.error({ err }, 'Failed to generate shill tweet')
    return `Just launched $${token.symbol} on Base! Send it. 🚀\n${clankerLink}`
  }
}
