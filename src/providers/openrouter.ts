import { EventSourceParserStream } from 'eventsource-parser/stream'

const baseUrl = 'https://openrouter.ai/api/v1'
export type Message = { role: 'system' | 'user' | 'assistant'; content: string }
export type Effort = 'none' | 'minimal' | 'low' | 'medium' | 'high'
export type Model = { efforts?: Effort[]; id: string; name?: string; input: number; output: number }
export type Usage = { cost?: number; input: number; output: number }
export type ReplyEnd = { limited: boolean; usage?: Usage }

function record(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined
}
function array(value: unknown): unknown[] {
  return Array.isArray(value) ? value : []
}
function price(value: unknown) {
  if (typeof value !== 'string' || !value.trim()) return NaN
  const rate = Number(value) * 1_000_000
  return rate >= 0 && Number.isFinite(rate) ? rate : NaN
}

export class ConnectionError extends Error {}
export class InvalidKeyError extends ConnectionError {}
export const connectionMessage = (error: unknown) => {
  if (error instanceof ConnectionError) return error.message
  if (error instanceof Error && error.name === 'TimeoutError')
    return 'OpenRouter timed out. Try again.'
  return 'The connection to OpenRouter dropped or returned unreadable data. Try again.'
}

function parseModel(value: unknown): Model | undefined {
  const data = record(value)
  const pricing = record(data?.pricing)
  if (typeof data?.id !== 'string' || !/^[a-z0-9._/-]+(?::[a-z0-9._-]+)?$/i.test(data.id)) return
  const arch = record(data.architecture)
  if (
    !array(arch?.input_modalities).includes('text') ||
    !array(arch?.output_modalities).includes('text')
  )
    return
  if (
    !array(data.supported_parameters).includes('tools') ||
    typeof data.context_length !== 'number' ||
    data.context_length < 8192
  )
    return
  const input = price(pricing?.prompt)
  const output = price(pricing?.completion)
  if (!Number.isFinite(input) || !Number.isFinite(output)) return
  const model: Model = { id: data.id, input, output }
  if (array(data.supported_parameters).includes('reasoning'))
    model.efforts = ['low', 'medium', 'high']
  return model
}

// Skip Google families and automatic routers that could select them.
function excludedModel(id: string) {
  return (
    /^(google|openrouter)\//i.test(id) ||
    /(?:^|[._/-])(?:gemma|gemini)(?:$|[./:_-]|[0-9])/i.test(id)
  )
}

const preferredFreeModel = 'meta/muse-ember-1.1:free'

export function selectModels(data: unknown) {
  const models = array(record(data)?.data)
    .map(parseModel)
    .filter((model) => model !== undefined)
    .filter((model) => !excludedModel(model.id))
    .sort((a, b) => a.input + a.output - (b.input + b.output) || a.id.localeCompare(b.id))
  const free = models.filter((model) => model.input + model.output === 0)
  const preferred = free.findIndex((model) => model.id === preferredFreeModel)
  if (preferred > 0) free.unshift(...free.splice(preferred, 1))
  const paid = models.filter((model) => model.input + model.output > 0)
  return [...free, ...paid]
}

export function modelPrice(model: Model) {
  if (model.input + model.output === 0) return 'Free listing'
  return '$' + model.input + ' input / $' + model.output + ' output per million tokens'
}

function rateLimitMessage(headers: Headers) {
  const now = Date.now()
  const retry = headers.get('retry-after')?.trim()
  const delay = retry && /^\d+$/.test(retry) ? now + Number(retry) * 1000 : Date.parse(retry ?? '')
  const reset = Number(headers.get('x-ratelimit-reset'))
  const until = Math.max(...[delay, reset].filter((t) => t > now && t < now + 7 * 86400000))
  const wait = Number.isFinite(until)
    ? ' Try again after ' + new Date(until).toLocaleString() + '.'
    : ' No retry time was provided.'
  return (
    'OpenRouter rate limit reached.' +
    wait +
    ' Say "check limits" to see your daily free allowance.'
  )
}

export class OpenRouter {
  constructor(
    private readonly key: string,
    private readonly request = fetch,
    private readonly timeout = 90000,
  ) {}

  private async send(path: string, signal: AbortSignal, payload?: object) {
    const response = await this.request(baseUrl + path, {
      method: payload ? 'POST' : 'GET',
      redirect: 'error',
      signal,
      headers: {
        ...(payload || path === '/key' ? { Authorization: 'Bearer ' + this.key } : {}),
        Accept: payload ? 'text/event-stream' : 'application/json',
        ...(payload ? { 'Content-Type': 'application/json' } : {}),
      },
      body: payload ? JSON.stringify(payload) : undefined,
    })
    if (response.ok) return response
    await response.body?.cancel().catch(() => {})
    if (payload && response.status === 401)
      throw new InvalidKeyError(
        'OpenRouter rejected the key. Enter a replacement in the hidden prompt, then choose a model and resend your message.',
      )
    if (response.status === 401 || response.status === 403)
      throw new ConnectionError(
        'OpenRouter rejected access. Check your key and account permissions.',
      )
    if (response.status === 402)
      throw new ConnectionError(
        'OpenRouter reports insufficient credits. Check your balance or choose a free model.',
      )
    if (response.status === 429) throw new ConnectionError(rateLimitMessage(response.headers))
    throw new ConnectionError('OpenRouter returned HTTP ' + response.status + '. Try again.')
  }

  async freeAllowance(signal: AbortSignal) {
    const response = await this.send('/key', AbortSignal.any([signal, AbortSignal.timeout(10000)]))
    const body = record(await response.json())
    const daily = record(record(body?.data)?.free_model_daily_requests)
    const remaining = daily?.remaining
    const limit = daily?.limit
    if (
      typeof remaining !== 'number' ||
      typeof limit !== 'number' ||
      !Number.isSafeInteger(remaining) ||
      !Number.isSafeInteger(limit) ||
      remaining < 0 ||
      remaining > limit ||
      limit <= 0
    )
      throw new ConnectionError('OpenRouter did not report a daily free allowance.')
    const balance = remaining + ' of ' + limit + ' daily free requests left. '
    return (
      balance +
      (remaining === 0
        ? 'Free models share this allowance. The next UTC day starts at 05:30 IST.'
        : 'Minute limits and provider capacity still apply. Say "change model" to choose another listing.')
    )
  }

  async models(signal: AbortSignal) {
    const response = await this.send(
      '/models?input_modalities=text&output_modalities=text',
      AbortSignal.any([signal, AbortSignal.timeout(Math.min(this.timeout, 15000))]),
    )
    const models = selectModels(await response.json())
    if (!models.length)
      throw new ConnectionError('OpenRouter returned no compatible models with listed pricing.')
    return models
  }

  async reply(
    model: Model,
    messages: Message[],
    signal: AbortSignal,
    onText: (text: string) => void,
    effort?: Effort,
  ): Promise<ReplyEnd> {
    const requestSignal = AbortSignal.any([signal, AbortSignal.timeout(this.timeout)])
    const response = await this.send('/chat/completions', requestSignal, {
      model: model.id,
      messages,
      stream: true,
      max_tokens: 2048,
      ...(effort ? { reasoning: { effort } } : {}),
      provider: { require_parameters: true, allow_fallbacks: false },
    })
    if (
      !response.body ||
      !/^text\/event-stream\b/i.test(response.headers.get('content-type') ?? '')
    ) {
      await response.body?.cancel().catch(() => {})
      throw new ConnectionError('OpenRouter did not return a reply stream.')
    }
    const stream = response.body
      .pipeThrough(new TextDecoderStream())
      .pipeThrough(new EventSourceParserStream({ maxBufferSize: 256 * 1024, onError: 'terminate' }))

    let finish: string | undefined
    let usage: Usage | undefined
    let emitted = 0
    for await (const event of stream) {
      requestSignal.throwIfAborted()
      if (event.data === '[DONE]') {
        if (!emitted || !finish) break
        return { limited: finish === 'length', usage }
      }
      let data: Record<string, unknown> | undefined
      try {
        data = record(JSON.parse(event.data))
      } catch {
        /* Render a safe error below. */
      }
      if (!data) throw new ConnectionError('OpenRouter returned a malformed reply event.')
      if (data.error || event.event === 'error')
        throw new ConnectionError('OpenRouter interrupted the reply. You can send another request.')
      const stats = record(data.usage)
      if (typeof stats?.prompt_tokens === 'number' && typeof stats.completion_tokens === 'number')
        usage = {
          input: stats.prompt_tokens,
          output: stats.completion_tokens,
          ...(typeof stats.cost === 'number' && Number.isFinite(stats.cost) && stats.cost >= 0
            ? { cost: stats.cost }
            : {}),
        }
      const choice = record(array(data.choices)[0])
      if (!choice && !stats)
        throw new ConnectionError('OpenRouter returned an unexpected reply event.')
      const reason = choice?.finish_reason
      if (typeof reason === 'string') {
        if (reason !== 'stop' && reason !== 'length')
          throw new ConnectionError('OpenRouter could not complete the reply.')
        finish = reason
      }
      const delta = record(choice?.delta)?.content
      if (typeof delta === 'string' && delta) {
        emitted += delta.length
        if (emitted > 32000) throw new ConnectionError('The reply exceeded Velsa’s display limit.')
        onText(delta)
      }
    }
    requestSignal.throwIfAborted()
    throw new ConnectionError('The reply ended early. You can send the request again.')
  }
}
