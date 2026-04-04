import { state } from '../../state.js'
import type { Address } from 'viem'

export async function handleGetTokens(url: URL): Promise<Response> {
  const status = url.searchParams.get('status') as 'active' | 'dead' | 'pending' | undefined
  const tokens = await state.listTokens(status ?? undefined)
  return Response.json(tokens)
}

export async function handleGetToken(address: string): Promise<Response> {
  const token = await state.getToken(address as Address)
  if (!token) return Response.json({ error: 'Not found' }, { status: 404 })
  return Response.json(token)
}
