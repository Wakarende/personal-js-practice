import Anthropic from '@anthropic-ai/sdk'
import { NextRequest, NextResponse } from 'next/server'

const client = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
})

export async function POST(req: NextRequest) {
  try {
    // 1. Parse and log the incoming body
    const body = await req.json()
    const { messages, systemPrompt } = body

    console.log('[discuss] API key present:', !!process.env.ANTHROPIC_API_KEY)
    console.log('[discuss] messages count:', messages?.length)
    console.log('[discuss] systemPrompt length:', systemPrompt?.length)
    console.log('[discuss] last message role:', messages?.[messages.length - 1]?.role)

    // 2. Call Anthropic
    console.log('[discuss] calling Anthropic...')
    const response = await client.messages.create({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 1000,
      system: systemPrompt,
      messages,
    })

    console.log('[discuss] response received, stop_reason:', response.stop_reason)
    const text =
      response.content[0].type === 'text' ? response.content[0].text : ''
    return NextResponse.json({ text })
  } catch (err: unknown) {
    // Log the full error object
    console.error('[discuss] FULL ERROR:', err)
    if (err instanceof Error) {
      console.error('[discuss] message:', err.message)
      console.error('[discuss] stack:', err.stack)
    }
    // Anthropic API errors carry a status field
    const anyErr = err as Record<string, unknown>
    if (anyErr?.status) console.error('[discuss] status:', anyErr.status)
    if (anyErr?.error) console.error('[discuss] error body:', JSON.stringify(anyErr.error))

    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unknown error' },
      { status: 500 }
    )
  }
}
