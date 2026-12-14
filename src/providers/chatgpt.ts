import { createParser } from 'eventsource-parser'
import { resource, type Grant } from './chatgpt-auth.js'
import { connectPlan } from './chatgpt-session.js'
import {
  ConnectionError,
  type Message,
  type Effort,
  type Model,
  type ReplyEnd,
  type Usage,
} from './openrouter.js'

export const manageUsage = 'Manage usage at https://chatgpt.com/settings/usage'
const limit = 'ChatGPT plan limit reached. ' + manageUsage
const reconnect =
  'ChatGPT session expired or access was denied. Say "use ChatGPT" to sign in again.'

type PlanEvent = {
  type?: string
  error?: { code?: string }
  delta?: unknown
  code?: string
  response?: {
    error?: { code?: string }
    usage?: { input_tokens: number; output_tokens: number }
  }
}
const bound = 1024 * 1024
function planError(data: PlanEvent) {
  const code = data.response?.error?.code ?? data.error?.code ?? data.code
  switch (code) {
    case 'subscription_sharing_usage_limit_exceeded':
      return limit
    case 'subscription_sharing_usage_unavailable':
      return 'ChatGPT usage could not be checked. Try later. ' + manageUsage
    case 'subscription_sharing_user_not_eligible':
      return 'This ChatGPT account or workspace is ineligible for plan usage.'
    case 'subscription_sharing_unsupported_capability':
      return 'ChatGPT rejected this model or request feature. Say "change model" to choose another.'
    case 'subscription_sharing_route_not_supported':
      return 'This endpoint is unavailable for ChatGPT plan usage.'
    case 'subscription_sharing_invalid_user':
      return reconnect
    case 'subscription_sharing_user_unavailable':
      return 'ChatGPT account information is temporarily unavailable.'
    default:
      return undefined
  }
}

function diagnostic(response: Response) {
  const mime = response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase()
  const format = !mime
    ? 'no content type'
    : [
          'text/event-stream',
          'application/json',
          'text/plain',
          'text/html',
          'application/octet-stream',
        ].includes(mime)
      ? mime
      : 'other content type'
  return ' (HTTP ' + response.status + ', ' + format + ')'
}

function parseEvent(raw: string, response: Response): PlanEvent {
  try {
    const parsed: unknown = JSON.parse(raw)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed as PlanEvent
  } catch {
    /* Never echo the raw body. */
  }
  throw new ConnectionError('Malformed ChatGPT event' + diagnostic(response))
}

// Some intermediaries drop or rewrite Content-Type. Verify the event framing itself.
async function* readEvents(response: Response): AsyncGenerator<PlanEvent> {
  const info = diagnostic(response)
  if (!response.body) throw new ConnectionError('Empty ChatGPT response' + info)
  const queue: string[] = []
  const parser = createParser({
    maxBufferSize: bound,
    onEvent: (event) => queue.push(event.data),
    onError: () => {
      throw new ConnectionError('Invalid ChatGPT event stream' + info)
    },
  })
  let format: 'json' | 'events' | undefined
  let json = ''
  for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
    if (!format) {
      const first = chunk.trimStart()[0]
      if (!first) continue
      if (first === '<')
        throw new ConnectionError('ChatGPT returned a web page instead of events' + info)
      format = first === '{' ? 'json' : 'events'
    }
    if (format === 'json') {
      if (json.length + chunk.length > bound)
        throw new ConnectionError('ChatGPT JSON exceeded the size limit' + info)
      json += chunk
      continue
    }
    parser.feed(chunk)
    for (const raw of queue) {
      if (raw === '[DONE]') return
      yield parseEvent(raw, response)
    }
    queue.length = 0
  }
  if (!format) throw new ConnectionError('Empty ChatGPT response' + info)
  if (format === 'json') {
    const data = parseEvent(json, response)
    throw new ConnectionError(
      (planError(data) ?? 'ChatGPT returned JSON instead of a completed event stream') + info,
    )
  }
}

export class ChatGPT {
  private session?: Grant
  constructor(
    private readonly login = connectPlan,
    private readonly request = fetch,
  ) {}

  private async send(signal: AbortSignal, body?: object) {
    if (!this.session) throw new ConnectionError(reconnect)
    if (this.session.expiresAt <= Date.now() + 60000) this.session = await this.login(signal, false)
    const response = await this.request(resource + (body ? '/responses' : '/models'), {
      method: body ? 'POST' : 'GET',
      redirect: 'error',
      signal,
      headers: {
        Authorization: 'Bearer ' + this.session.access,
        Accept: body ? 'text/event-stream' : 'application/json',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    })
    if (response.ok) return response
    if (response.body && response.headers.get('content-type')?.toLowerCase().includes('json')) {
      let raw = ''
      for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
        if (raw.length + chunk.length > bound) {
          raw = ''
          break
        }
        raw += chunk
      }
      if (raw) {
        const reason = planError(parseEvent(raw, response))
        if (reason) throw new ConnectionError(reason + diagnostic(response))
      }
    } else await response.body?.cancel().catch(() => {})
    if (response.status === 401 || response.status === 403) {
      this.session = undefined
      throw new ConnectionError(reconnect)
    }
    if (response.status === 429)
      throw new ConnectionError('ChatGPT is rate limited. ' + manageUsage)
    throw new ConnectionError('ChatGPT returned HTTP ' + response.status + '. No automatic retry.')
  }

  async models(signal: AbortSignal, interactive = true): Promise<Model[]> {
    this.session = await this.login(signal, interactive)
    const response = await this.send(AbortSignal.any([signal, AbortSignal.timeout(15000)]))
    const data = (await response.json()) as { models?: unknown }
    if (!Array.isArray(data.models)) throw new ConnectionError('ChatGPT model catalog unavailable.')
    const models: Model[] = []
    for (const entry of data.models as Record<string, unknown>[]) {
      if (
        entry?.visibility !== 'list' ||
        typeof entry.slug !== 'string' ||
        !/^[a-zA-Z0-9._-]{1,120}$/.test(entry.slug)
      )
        continue
      const name =
        typeof entry.display_name === 'string' && /^[ -~]{1,100}$/.test(entry.display_name)
          ? entry.display_name
          : entry.slug
      const levels = entry.supported_reasoning_levels ?? entry.supported_reasoning_efforts
      const efforts: Effort[] = []
      if (Array.isArray(levels)) {
        for (const item of levels as unknown[]) {
          const level =
            typeof item === 'string' ? item : (item as { effort?: unknown } | null)?.effort
          if (
            level === 'none' ||
            level === 'minimal' ||
            level === 'low' ||
            level === 'medium' ||
            level === 'high'
          )
            efforts.push(level)
        }
      }
      models.push({ id: entry.slug, name, input: 0, output: 0, efforts })
    }
    if (!models.length)
      throw new ConnectionError('No eligible ChatGPT models are listed for this account.')
    return models
  }

  async reply(
    model: Model,
    messages: Message[],
    signal: AbortSignal,
    onText: (text: string) => void,
    effort?: Effort,
  ): Promise<ReplyEnd> {
    const response = await this.send(AbortSignal.any([signal, AbortSignal.timeout(180000)]), {
      model: model.id,
      store: false,
      ...(effort ? { reasoning: { effort } } : {}),
      stream: true,
      instructions: messages.find((m) => m.role === 'system')?.content,
      input: messages.filter((m) => m.role !== 'system'),
    })
    let length = 0
    for await (const data of readEvents(response)) {
      signal.throwIfAborted()
      if (data.type === 'response.output_text.delta' || data.type === 'response.refusal.delta') {
        if (typeof data.delta !== 'string') throw new ConnectionError('Invalid ChatGPT text event.')
        length += data.delta.length
        if (length > 32000) throw new ConnectionError('ChatGPT reached the display limit.')
        onText(data.delta)
      } else if (data.type === 'response.completed') {
        if (!length) throw new ConnectionError('ChatGPT returned no text.')
        const stats = data.response?.usage
        let usage: Usage | undefined
        if (
          stats &&
          Number.isSafeInteger(stats.input_tokens) &&
          Number.isSafeInteger(stats.output_tokens)
        )
          usage = { input: stats.input_tokens, output: stats.output_tokens }
        return { limited: false, usage }
      } else if (data.type === 'response.incomplete') {
        throw new ConnectionError('ChatGPT returned an incomplete reply.')
      } else if (data.type === 'response.failed' || data.type === 'error' || data.error) {
        throw new ConnectionError(
          (planError(data) ?? 'ChatGPT could not complete the reply.') + diagnostic(response),
        )
      }
    }
    throw new ConnectionError('ChatGPT stream ended before completion.' + diagnostic(response))
  }
}
