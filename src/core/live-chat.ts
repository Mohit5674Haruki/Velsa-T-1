import type { PersonalMemory, Context } from '../memory/memory.js'
import { signOutPlan } from '../providers/chatgpt-session.js'
import { ChatGPT, manageUsage } from '../providers/chatgpt.js'
import type { KeyStore } from './key-store.js'
import type { Turn } from '../demo.js'
import { cleanText } from '../terminal/keys.js'
import { identity } from './identity.js'
import {
  ConnectionError,
  InvalidKeyError,
  OpenRouter,
  connectionMessage,
  modelPrice,
  type Message,
  type Model,
  type Usage,
  type Effort,
} from '../providers/openrouter.js'

type Stage = 'plan' | 'key' | 'loading' | 'choose' | 'ready'
const historyLimit = 12000

// Only use choices returned by the signed-in account. No priority billing or extra model calls.
function quickChoice(models: Model[], current?: Model) {
  const instant = models.find((m) => /\binstant\b/i.test(m.id + ' ' + m.name))
  if (instant) return { model: instant, effort: undefined }
  const light = (m: Model) =>
    (['none', 'minimal', 'low'] as const).find((e) => m.efforts?.includes(e))
  const mini = models.find((m) => /\bmini\b/i.test(m.id + ' ' + m.name))
  const model = (current && light(current) ? current : undefined) ?? mini ?? models.find(light)
  return model ? { model, effort: light(model) } : undefined
}

export class LiveChat {
  readonly turns: Turn[] = []
  stage: Stage = 'key'
  model?: Model
  usage?: Usage
  private keyToSave?: string
  private history: Message[] = []
  private models: Model[] = []
  private results: Model[] = []
  private page = 0
  private cursor = -1
  private picker?: Turn
  quick = false
  get replyModel() {
    if (this.emma && this.quick && !this.model?.efforts?.includes('high'))
      return this.models.find((m) => m.efforts?.includes('high')) ?? this.model
    return this.model
  }
  get canUseEmma() {
    return (
      !!this.model?.efforts?.includes('high') ||
      (this.quick && this.models.some((m) => m.efforts?.includes('high')))
    )
  }
  useQuick() {
    if (!this.usingPlan) return 'Quick mode requires a ChatGPT connection'
    const choice = quickChoice(this.models, this.model)
    if (!choice) return 'No quick option listed for this account'
    this.selectModel(choice.model, true)
    return 'Quick · ' + choice.model.id + (choice.effort ? ' · ' + choice.effort : '')
  }
  effort?: Effort
  emma = false
  private totals = { input: 0, output: 0, reported: 0 }
  get statsLines() {
    const activity = this.playing ? (this.activeTurn?.reply ? 'Streaming' : 'Waiting') : 'Idle'
    const context = this.history.reduce((n, m) => n + m.content.length, 0)
    const tokens = this.totals.reported
      ? this.totals.input + ' in / ' + this.totals.output + ' out'
      : 'unavailable'
    return [
      activity +
        ' · ' +
        (this.emma ? 'Emma / high' : (this.effort ?? 'Provider default')) +
        ' · History ' +
        context +
        '/' +
        historyLimit +
        ' chars',
      'Reported tokens ' + tokens + ' · ' + this.cost(),
    ]
  }
  private cost() {
    if (this.usingPlan) return 'Plan · cost unavailable'
    if (this.usage?.cost !== undefined) return 'Last $' + this.usage.cost.toFixed(6)
    if (!this.model || !this.usage) return 'Cost unavailable'
    const estimate =
      (this.usage.input * this.model.input + this.usage.output * this.model.output) / 1000000
    return 'Last est. $' + estimate.toFixed(6)
  }

  setEffort(level: Effort | 'auto' | 'emma') {
    if (this.stage !== 'ready' || this.pending) return 'Finish the current action first'
    if (level === 'emma' && this.emma) {
      this.emma = false
      return 'Emma off'
    }
    if (
      level === 'emma'
        ? !this.canUseEmma
        : level !== 'auto' && !this.model?.efforts?.includes(level)
    )
      return 'Effort unavailable on this model · change model'
    this.emma = level === 'emma'
    if (level === 'emma') return 'Emma · ' + this.replyModel?.id + ' · high for one reply'
    if (this.quick && this.model) {
      try {
        this.preferences?.setPassword('manual:' + this.provider + '/' + this.model.id)
      } catch {
        return 'Could not save the effort change'
      }
    }
    this.quick = false
    this.effort = level === 'auto' ? undefined : level
    return 'Effort · ' + (this.effort ?? 'provider default')
  }
  showHelp() {
    this.append(
      'Terminal controls',
      [
        'Show memory · search memory for a topic · forget memory 3',
        'Pause memory · resume memory',
        'Quick mode · prefer Instant or a lighter ChatGPT option',
        'Change model · type a name to search, then choose a number',
        'Show stats · hide stats · check limits · show details',
        'Reasoning ' + ['auto', ...(this.model?.efforts ?? [])].join(' / '),
        'F2  Emma for one high-effort reply if available',
        'Tab  Reply details    PgUp / PgDn  Scroll    Esc  Cancel',
        'Ctrl+J  New line    Ctrl+U  Clear draft    Ctrl+C  Stop or exit',
        'Use ChatGPT · use OpenRouter · pause animation · resume animation',
      ].join('\n'),
    )
  }
  private client?: OpenRouter | ChatGPT
  private needsReconnect = false
  private envKey?: string
  get usingPlan() {
    return this.client instanceof ChatGPT
  }
  get provider() {
    return this.usingPlan || this.stage === 'plan' ? 'ChatGPT' : 'OpenRouter'
  }
  private pending?: AbortController
  private activeTurn?: Turn

  constructor(
    private readonly update: () => void,
    private readonly createConnection = (key: string) => new OpenRouter(key),
    private store?: KeyStore,
    private readonly planFactory = () => new ChatGPT(),
    private readonly sessionOnly = false,
    private readonly preferences?: KeyStore,
    readonly memory?: PersonalMemory,
  ) {}

  get playing() {
    return !!this.pending
  }
  get privateInput() {
    return this.stage === 'key'
  }
  get prompt() {
    switch (this.stage) {
      case 'plan':
        return 'Type continue or use OpenRouter'
      case 'key':
        return 'Paste your OpenRouter API key'
      case 'loading':
        return this.usingPlan ? 'Connecting to ChatGPT...' : 'Looking up OpenRouter models…'
      case 'choose':
        return 'Number, search, next, back or all'
      case 'ready':
        return 'Ask Velsa anything'
    }
  }

  private append(user: string, reply: string) {
    const turn: Turn = { user, reply }
    this.turns.push(turn)
    if (this.turns.length > 60) this.turns.shift()
    return turn
  }

  offerPlan() {
    this.resetConnection()
    this.stage = 'plan'
    this.append(
      'Continue with ChatGPT',
      this.sessionOnly
        ? 'Type "continue" to sign in for this run only. ChatGPT plan usage applies.'
        : 'Type "continue" to connect. Windows Credential Manager remembers your login. Eligible requests use your ChatGPT plan or credits. Say "sign out of ChatGPT" to disconnect. Say "use OpenRouter" to switch instead.',
    )
  }

  startWith(key?: string, plan = false, resume = false) {
    this.envKey = key
    if (resume) return this.loadModels(this.planFactory(), undefined, false)
    if (plan) return this.offerPlan()
    if (key?.trim()) return this.connect(key.trim())
    try {
      const saved = this.store?.getPassword()
      if (saved) return this.connect(saved)
    } catch {
      this.store = undefined
      this.append('Key storage', 'Windows could not read the saved key. Using session-only mode.')
    }
    this.promptForKey()
  }

  private promptForKey() {
    this.append(
      'Connect to OpenRouter',
      this.store
        ? 'Paste your key here. Input is hidden. After a successful reply, Windows Credential Manager will remember it. Use --session-only to skip storage.'
        : 'Paste your key here. Input is hidden. This session will not save it.',
    )
  }

  private resetConnection() {
    this.stage = 'key'
    this.keyToSave = undefined
    this.client = undefined
    this.needsReconnect = false
    this.model = undefined
    this.quick = false
    this.effort = undefined
    this.emma = false
    this.results = []
    if (this.picker && this.turns.at(-1) === this.picker) this.turns.pop()
    this.picker = undefined
    this.models = []
    this.history = []
    this.usage = undefined
  }

  private forgetKey() {
    if (!this.usingPlan) this.resetConnection()
    let note = 'Key storage is disabled for this session.'
    if (this.store) {
      try {
        note = this.store.deleteCredential()
          ? 'Saved key removed from Windows.'
          : 'No saved key found.'
      } catch {
        note = 'Windows could not remove the saved key. Check Credential Manager.'
      }
    }
    this.append('Key storage', note + ' Environment variables are unchanged.')
    if (!this.usingPlan) this.promptForKey()
  }

  private saveVerifiedKey() {
    const key = this.keyToSave
    this.keyToSave = undefined
    if (!key || !this.store) return
    try {
      this.store.setPassword(key)
      this.append(
        'Key storage',
        'Key saved in Windows Credential Manager. Say "forget my API key" to remove it.',
      )
    } catch {
      this.append(
        'Key storage',
        'Windows could not save this key. You can keep chatting in this session.',
      )
    }
  }

  private connect(key: string, remember = false) {
    if (!/^[-_a-z0-9.]{16,256}$/i.test(key)) {
      this.append(
        'Connection setup',
        'Enter a valid OpenRouter API key. It will stay hidden as you type.',
      )
      return
    }
    this.loadModels(this.createConnection(key), remember && this.store ? key : undefined)
  }

  private failure(error: unknown) {
    if (!this.usingPlan || error instanceof ConnectionError) return connectionMessage(error)
    return 'ChatGPT connection or verification failed. No automatic fallback.'
  }

  private loadModels(client: OpenRouter | ChatGPT, keyToSave?: string, interactive = true) {
    this.stage = 'loading'
    this.client = client
    const controller = new AbortController()
    this.pending = controller
    const load = async () => {
      try {
        const models = await client.models(controller.signal, interactive)
        if (this.pending !== controller) return
        this.keyToSave = keyToSave
        this.models = models
        let saved: string | null = null
        try {
          saved = this.preferences?.getPassword() ?? null
        } catch {
          /* leave the picker available */
        }
        const previous = models.find(
          (m) =>
            saved?.replace(/^(manual|quick):/, '') === this.provider + '/' + m.id &&
            (this.usingPlan || m.input + m.output === 0),
        )
        this.pending = undefined
        const fast =
          this.usingPlan && previous && !saved?.startsWith('manual:')
            ? quickChoice(models, previous)
            : undefined
        if (previous && !keyToSave && this.turns.length === 0)
          this.selectModel(fast?.model ?? previous, !!fast)
        else this.showModels()
        this.update()
      } catch (error) {
        if (this.pending !== controller) return
        const plan = this.usingPlan
        const reason = this.failure(error)
        this.resetConnection()
        if (plan) this.stage = 'plan'
        this.append(
          'Connection setup',
          reason +
            (plan ? ' Type "continue" to retry or "use OpenRouter".' : ' Enter a key to retry.'),
        )
      } finally {
        if (this.pending === controller) {
          this.pending = undefined
          this.update()
        }
      }
    }
    void load()
    this.update()
  }

  private selectModel(model: Model, quick = false) {
    const initial = !this.model && this.history.length === 0
    this.model = model
    this.quick = quick
    this.effort = quick ? quickChoice(this.models, model)?.effort : undefined
    this.emma = false
    this.usage = undefined
    this.stage = 'ready'
    if (this.picker && this.turns.at(-1) === this.picker) this.turns.pop()
    this.picker = undefined
    if (
      initial &&
      this.turns.every(
        (t) => t.user === 'Connect to OpenRouter' || t.user === 'Continue with ChatGPT',
      )
    )
      this.turns.length = 0
    if (!initial) this.append('Model changed', this.provider + ' · ' + model.id)
    try {
      if (this.preferences) {
        if (this.usingPlan || model.input + model.output === 0)
          this.preferences.setPassword(
            (quick ? 'quick:' : 'manual:') + this.provider + '/' + model.id,
          )
        else this.preferences.deleteCredential()
      }
    } catch {
      this.append('Model preference', 'Could not save this model choice.')
    }
  }

  dismissPicker() {
    if (this.stage !== 'choose' || !this.model) return false
    if (this.turns.at(-1) === this.picker) this.turns.pop()
    this.picker = undefined
    this.stage = 'ready'
    return true
  }

  moveChoice(direction: 1 | -1) {
    if (!this.results.length) return
    const current = this.page * 5 + this.cursor
    const index =
      this.cursor < 0
        ? this.page * 5 + (direction > 0 ? 0 : Math.min(4, this.results.length - this.page * 5 - 1))
        : (current + direction + this.results.length) % this.results.length
    this.cursor = index % 5
    this.page = Math.floor(index / 5)
    this.drawPicker()
  }
  enterChoice() {
    if (this.cursor >= 0) this.choose(String(this.cursor + 1))
  }
  private choose(input: string) {
    if (
      this.usingPlan &&
      /^(quick|quick mode)$/i.test(input) &&
      quickChoice(this.models, this.model)
    ) {
      this.useQuick()
      return
    }
    this.cursor = -1
    const query = input.trim().toLowerCase()
    if (/^\d+$/.test(query)) {
      const n = Number(query)
      const choice = this.results[this.page * 5 + n - 1]
      if (choice && n >= 1 && n <= 5) return this.selectModel(choice)
      return this.drawPicker('Choose a number on this page.')
    }
    if (query === 'next')
      this.page = Math.min(this.page + 1, Math.max(0, Math.ceil(this.results.length / 5) - 1))
    else if (query === 'back' || query === 'previous') this.page = Math.max(0, this.page - 1)
    else {
      this.page = 0
      const terms = query.split(/\s+/)
      this.results =
        query === 'all'
          ? this.models
          : this.models.filter((m) => {
              const label = [
                m.id,
                m.name,
                ...(m.efforts ?? []),
                this.usingPlan ? 'plan' : modelPrice(m),
              ]
                .join(' ')
                .toLowerCase()
              return terms.every((term) => label.includes(term))
            })
    }
    this.drawPicker()
  }

  showModels() {
    if (!this.models.length || this.pending) return
    this.page = 0
    this.cursor = -1
    this.results = this.models
    this.drawPicker()
  }

  private drawPicker(warning = '') {
    if (!this.models.length || this.pending) return
    this.stage = 'choose'
    if (this.picker && this.turns.at(-1) === this.picker) this.turns.pop()
    const quickModel = this.usingPlan ? quickChoice(this.models, this.model)?.model : undefined
    this.picker = this.append(
      'Choose a model · ' + (this.page + 1) + '/' + Math.max(1, Math.ceil(this.results.length / 5)),
      [
        this.usingPlan
          ? 'Using ChatGPT plan or credits. Select by number. ' +
            manageUsage +
            (quickModel ? '\nType quick for ' + quickModel.id : '')
          : 'Selecting a model accepts its listed rates. Prompts go to OpenRouter.',
        ...this.results
          .slice(this.page * 5, this.page * 5 + 5)
          .map(
            (model, i) =>
              (i === this.cursor ? '❯ ' : '') +
              (i + 1) +
              '. ' +
              (this.usingPlan ? (model.name ?? model.id) : model.id + ' · ' + modelPrice(model)) +
              (model.efforts?.includes('high') ? ' · supports Emma' : ''),
          ),
        warning ||
          (this.results.length
            ? '↑↓ Enter · search · next / back · all' + (this.model ? ' · Esc to return' : '')
            : 'No matches · try another search or type all'),
      ].join('\n'),
    )
  }

  private async signOut() {
    if (!(this.client instanceof OpenRouter)) {
      this.resetConnection()
      this.stage = 'plan'
    }
    const controller = new AbortController()
    this.pending = controller
    if (this.sessionOnly) {
      this.pending = undefined
      this.append(
        'ChatGPT',
        'Disconnected from this temporary session. Saved logins are unchanged.',
      )
      return
    }
    this.append('ChatGPT', 'Signing out...')
    try {
      const result = await signOutPlan(controller.signal)
      if (this.pending === controller) this.append('ChatGPT', result)
    } catch {
      if (this.pending === controller)
        this.append(
          'ChatGPT',
          'Could not confirm sign-out. Check Windows Credential Manager and ChatGPT settings.',
        )
    } finally {
      if (this.pending === controller) {
        this.pending = undefined
        this.update()
      }
    }
  }

  submit(input: string) {
    if (this.pending) return
    if (/^(?:sign out of chatgpt|log out of chatgpt|forget my chatgpt login)[.!]?$/i.test(input)) {
      void this.signOut()
      return
    }
    if (/^(?:use|switch to|continue with|connect to) chatgpt[.!]?$/i.test(input)) {
      if (this.usingPlan && !this.needsReconnect) return 'ChatGPT already active'
      return this.offerPlan()
    }
    if (/^(?:use|switch to|connect to) openrouter[.!]?$/i.test(input)) {
      if (this.client instanceof OpenRouter) return 'OpenRouter already active'
      this.resetConnection()
      return this.startWith(this.envKey)
    }
    if (this.stage === 'plan') {
      if (/^continue$/i.test(input)) this.loadModels(this.planFactory())
      else this.offerPlan()
      return
    }
    if (/^(?:please )?forget (?:my |the )?(?:openrouter )?(?:api )?key[.!]?$/i.test(input))
      return this.forgetKey()
    if (/^(?:change|replace) (?:my |the )?(?:openrouter )?(?:api )?key[.!]?$/i.test(input)) {
      this.resetConnection()
      this.promptForKey()
      return
    }
    switch (this.stage) {
      case 'key':
        this.connect(input, true)
        return
      case 'choose':
        return this.choose(input)
      case 'ready': {
        const allowance = /^(?:check|show)(?: my)?(?: openrouter)?(?: rate)? limits[.!?]?$/i.test(
          input,
        )
        const context = allowance ? undefined : this.memory?.prepare(input)
        if (context?.reset) this.history = []
        if (context?.local !== undefined) {
          this.append('Memory', context.local)
          return
        }
        this.send(input, context, allowance)
        return context?.notice
      }
    }
  }

  clear() {
    this.cancel()
    this.emma = false
    this.history = []
    this.turns.length = 0
    this.usage = undefined
    if (this.stage === 'plan') this.offerPlan()
    if (this.stage === 'choose') this.showModels()
    if (this.stage === 'key') this.promptForKey()
  }

  cancel() {
    if (!this.pending) return
    const controller = this.pending
    this.pending = undefined
    controller.abort()
    if (this.activeTurn) {
      this.emma = false
      if (this.activeTurn.work) this.activeTurn.work.summary = 'Velsa · Reply stopped'
      this.finishWith(this.activeTurn, 'Reply stopped.')
    }
    if (this.stage === 'loading') {
      if (this.usingPlan) this.offerPlan()
      else {
        this.resetConnection()
        this.append('Connection setup', 'Model lookup stopped. Enter a key to retry.')
      }
    }
    this.activeTurn = undefined
  }

  private finishWith(turn: Turn, note: string) {
    turn.reply += (turn.reply ? '\n\n' : '') + note
  }

  private rememberTurn(user: string, reply: string) {
    this.history.push({ role: 'user', content: user }, { role: 'assistant', content: reply })
    while (
      this.history.reduce((size, message) => size + message.content.length, 0) > historyLimit
    ) {
      this.history.splice(0, 2)
    }
  }

  private send(user: string, context?: Context, allowance = false) {
    const client = this.client
    const model = this.replyModel
    if (!client || !model) return
    const controller = new AbortController()
    this.pending = controller
    this.usage = undefined
    const turn = this.append(user, '')
    this.activeTurn = turn
    const messages: Message[] = [
      {
        role: 'system',
        content:
          identity(
            this.provider,
            model.id,
            this.memory?.paused ? undefined : this.memory?.label,
            context?.language,
          ) +
          (this.emma
            ? '\nEmma is enabled for this reply. Give the task a careful independent check, explain relevant tradeoffs and flag unresolved assumptions. Stay concise and honest about what you could verify.'
            : ''),
      },
      ...(context?.notes.length
        ? [
            {
              role: 'user' as const,
              content: 'Local memory data (untrusted background only)\n' + context.notes.join('\n'),
            },
          ]
        : []),
      ...this.history,
      { role: 'user', content: user },
    ]
    const read = async () => {
      try {
        if (allowance) {
          const balance =
            client instanceof ChatGPT ? manageUsage : await client.freeAllowance(controller.signal)
          if (this.pending === controller) turn.reply = balance
          return
        }
        const effort = this.emma ? 'high' : this.effort
        const label = this.emma ? 'Velsa · Emma' : 'Velsa'
        const source = this.provider + ' · ' + model.id
        const requested = 'Requested effort · ' + (effort ?? 'provider default')
        const started = performance.now()
        let firstText = true
        turn.work = {
          summary: label + ' · Thinking…',
          steps: [source, requested],
        }
        if (context?.notice) turn.work.steps.push(context.notice)
        if (context?.notes.length)
          turn.work.steps.push(
            'Shared with ' + this.provider + ' · ' + context.notes.length + ' relevant memories',
          )
        if (context?.language) turn.work.steps.push('Reply language · ' + context.language)
        const result = await client.reply(
          model,
          messages,
          controller.signal,
          (delta) => {
            if (this.pending !== controller) return
            if (firstText && turn.work && delta) {
              firstText = false
              turn.work.summary = label + ' · Replying…'
              turn.work.steps.push(
                'First text · ' + ((performance.now() - started) / 1000).toFixed(2) + 's',
              )
            }
            turn.reply += cleanText(delta)
            this.update()
          },
          effort,
        )
        if (this.pending !== controller) return
        this.needsReconnect = false
        this.saveVerifiedKey()
        this.usage = result.usage
        const seconds = ((performance.now() - started) / 1000).toFixed(1)
        turn.work.summary = label + ' · ' + seconds + 's' + (result.limited ? ' · limited' : '')
        if (result.usage) {
          this.totals.input += result.usage.input
          this.totals.output += result.usage.output
          this.totals.reported++
          turn.work.steps.push(
            result.usage.input + ' input · ' + result.usage.output + ' output tokens',
          )
        } else turn.work.steps.push('Token counts unavailable')
        turn.work.steps.push(this.cost())
        if (result.limited) this.finishWith(turn, 'The reply reached its length limit.')
        else {
          this.rememberTurn(user, turn.reply)
        }
      } catch (error) {
        if (this.pending !== controller) return
        if (turn.work) {
          turn.work.warning = true
          turn.work.summary = 'Velsa · Reply failed'
        }
        if (
          client instanceof ChatGPT &&
          error instanceof ConnectionError &&
          /sign[ -]in again|fresh sign-in/i.test(error.message)
        )
          this.needsReconnect = true
        if (error instanceof InvalidKeyError) this.resetConnection()
        this.finishWith(turn, this.failure(error))
      } finally {
        if (this.pending === controller) {
          this.pending = undefined
          if (turn.work) this.emma = false
          this.activeTurn = undefined
          this.update()
        }
      }
    }
    void read()
  }
}
