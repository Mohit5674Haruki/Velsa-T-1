import type { Control } from '../core/intents.js'
import type { LiveChat } from '../core/live-chat.js'
import { Demo, exampleFor, respond } from '../demo.js'
import { matchDemoRequest, type DemoAction } from './demo-request.js'
import type { Key } from './keys.js'
import type { Mode } from './orb.js'
import { Editor } from './text.js'

const commands = [
  ['workspace', 'Plan a morning from tasks.md'],
  ['project', 'List Velsa source and docs'],
  ['autonomous', 'Toggle local multi-step tasks'],
  ['fullaccess', 'Toggle expanded read access inside velsa -1'],
  ['emma', 'Switch the orb between Auto and Emma'],
  ['schedule', 'Preview a complex task in Emma'],
  ['conflict', 'See a paused edit'],
  ['memory', 'Browse, search or correct memories'],
  ['stats', 'Toggle session details'],
  ['motion', 'Pause or resume the orb'],
  ['orb', 'Switch Sixel and text rendering'],
  ['clear', 'Clear chat and return to the greeting'],
  ['home', 'Show the big orb without clearing chat'],
  ['help', 'Show keyboard shortcuts'],
  ['model', 'Search or switch models'],
  ['details', 'Expand or fold reply details'],
  ['limits', 'Check provider allowance'],
  ['quick', 'Prefer Instant or lighter ChatGPT effort'],
  ['auto', 'Use provider default effort'],
  ['low', 'Request low reasoning effort'],
  ['medium', 'Request medium reasoning effort'],
  ['high', 'Request high reasoning effort'],
  ['local', 'Work offline with notes and memory'],
  ['chatgpt', 'Use ChatGPT plan'],
  ['openrouter', 'Use OpenRouter'],
  ['signout', 'Sign out of ChatGPT'],
  ['exit', 'Close Velsa'],
] as const
type Command = (typeof commands)[number][0]
const demoOnly = new Set<Command>(['schedule', 'conflict'])
const liveOnly = new Set<Command>([
  'autonomous',
  'fullaccess',
  'project',
  'model',
  'details',
  'limits',
  'quick',
  'auto',
  'low',
  'medium',
  'high',
  'local',
  'chatgpt',
  'openrouter',
  'signout',
])
export class Session {
  readonly editor = new Editor()
  readonly demo = new Demo()
  readonly greeting: string
  private demoMode: Mode = 'auto'
  get mode(): Mode {
    return this.live ? (this.live.emma ? 'emma' : 'auto') : this.demoMode
  }
  set mode(value: Mode) {
    this.demoMode = value
  }
  home = false
  graphics = false
  stats = false
  scroll = 0
  maxScroll = 0
  pageSize = 1
  selection = 0
  notice = ''
  constructor(
    public motion: boolean,
    hour = new Date().getHours(),
    readonly live?: LiveChat,
  ) {
    const baseGreeting =
      hour < 12 ? 'Good morning, sir.' : hour < 17 ? 'Good afternoon, sir.' : 'Good evening, sir.'
    this.greeting = live?.memory?.greeting(baseGreeting) ?? baseGreeting
  }
  get turns() {
    return this.live?.turns ?? this.demo.turns
  }
  get playing() {
    return this.live?.playing ?? this.demo.playing
  }

  get menu() {
    if (
      this.live &&
      (this.live.stage !== 'ready' || this.live.awaitingShare || this.live.awaitingEdit)
    )
      return
    const value = this.editor.value
    if (this.live && /^\/memory\s/i.test(value)) return
    if (!value.startsWith('/') || value.includes('\n')) return
    const search = value.slice(1).trim().toLowerCase()
    const available = commands.filter(([name]) => {
      if (!this.live) return !liveOnly.has(name)
      if (
        this.live.local &&
        ['signout', 'model', 'limits', 'emma', 'quick', 'auto', 'low', 'medium', 'high'].includes(
          name,
        )
      )
        return false
      return !demoOnly.has(name)
    })
    const ranked = available
      .map(
        ([name, detail]) =>
          [
            name,
            this.live && name === 'workspace'
              ? 'List local documents'
              : this.live && name === 'emma'
                ? 'Toggle persistent high effort (F2)'
                : detail,
          ] as const,
      )
      .filter(([name, detail]) => name.startsWith(search) || detail.toLowerCase().includes(search))
    return ranked.sort(
      ([a], [b]) =>
        Number(b === search) - Number(a === search) ||
        Number(b.startsWith(search)) - Number(a.startsWith(search)),
    )
  }
  private setDetails(setting: 'on' | 'off' | 'toggle') {
    const work = this.turns.findLast((turn) => turn.work)?.work
    if (work) work.expanded = setting === 'toggle' ? !work.expanded : setting === 'on'
    else
      this.notice = this.live
        ? 'No reply details yet'
        : 'Ask me to plan your morning to see a sample task'
  }

  private run(name: Command | 'minimal' | 'none', user?: string, action?: DemoAction | Control) {
    const setting = action && 'setting' in action ? action.setting : 'toggle'
    switch (name) {
      case 'exit':
        return 'quit'
      case 'quick':
        this.notice = this.live?.useQuick() ?? ''
        break
      case 'none':
      case 'minimal':
      case 'low':
      case 'medium':
      case 'high':
      case 'auto':
        this.notice = this.live?.setEffort(name) ?? ''
        break
      case 'local':
      case 'chatgpt':
      case 'openrouter':
      case 'limits':
      case 'signout':
        this.notice =
          this.live?.submit(
            {
              local: 'use local',
              chatgpt: 'use ChatGPT',
              openrouter: 'use OpenRouter',
              limits: 'check limits',
              signout: 'sign out of ChatGPT',
            }[name],
          ) ?? ''
        break
      case 'model':
        if (this.live?.playing) this.notice = 'Stop the reply before choosing a model'
        else this.live?.showModels()
        break
      case 'home':
        this.home = this.turns.length > 0 && !this.home
        break
      case 'clear':
        if (this.live) this.live.clear()
        else this.demo.clear()
        break
      case 'stats':
        this.stats = setting === 'toggle' ? !this.stats : setting === 'on'
        break
      case 'details':
        this.setDetails(setting === 'on' || setting === 'off' ? setting : 'toggle')
        break
      case 'orb':
        this.graphics = setting === 'toggle' ? !this.graphics : setting === 'sixel'
        this.notice = this.graphics ? 'Sixel orb' : 'Text orb'
        break
      case 'motion':
        this.motion = setting === 'toggle' ? !this.motion : setting === 'on'
        this.notice = this.motion ? 'Orb motion on' : 'Orb motion paused'
        break
      case 'emma':
        if (this.live) {
          this.notice = this.live.setEffort('emma')
          break
        }
        this.mode = (setting === 'toggle' ? this.mode === 'auto' : setting === 'on')
          ? 'emma'
          : 'auto'
        this.notice = this.mode === 'emma' ? 'Emma · visual preview' : 'Auto · visual preview'
        break
      case 'schedule':
        this.mode = 'emma'
        this.notice = 'Emma · sample task'
        this.demo.start(exampleFor(name, user))
        break
      case 'autonomous':
      case 'fullaccess':
      case 'project':
        this.live?.submit('/' + name)
        break
      case 'conflict':
      case 'workspace':
      case 'memory':
        if (this.live) {
          this.live.submit('/' + name)
          break
        }
        this.demo.start(exampleFor(name, user))
        break
      case 'help':
        if (this.live) {
          this.live.showHelp()
          break
        }
        this.demo.start({
          user: user ?? '/help',
          reply:
            'Tell me what you need, sir. Try asking me to plan your morning or check deadlines. You can also ask me to show the details, switch to Emma or pause the animation.\n\nF2   Preview Emma\nTab   Expand the latest task\nPgUp / PgDn   Scroll the conversation\nCtrl+J   New line\nCtrl+U   Clear input\nCtrl+C   Stop a reply or exit when idle',
        })
    }
  }

  private runDisplay(action: Control) {
    this.editor.set('')
    this.scroll = 0
    return this.run(action.name, undefined, action)
  }

  handle(key: Key, inputWidth: number) {
    const menu = this.menu
    this.notice = ''
    if (
      this.live?.committing &&
      (key === 'interrupt' ||
        key === 'eof' ||
        key === 'escape' ||
        key === 'enter' ||
        key === 'toggleEmma')
    ) {
      this.notice = 'Finishing approved save…'
      return
    }
    if (key === 'interrupt' || key === 'eof') {
      if (this.playing || this.live?.awaitingShare || this.live?.awaitingEdit) {
        if (this.live) {
          if (this.live.awaitingEdit || this.live.awaitingShare) this.editor.set('')
          this.live.cancel()
        } else this.demo.cancel()
        return
      }
      return 'quit'
    }
    if (this.live?.awaitingShare || this.live?.awaitingEdit) {
      if (key === 'escape') {
        this.editor.set('')
        this.live.cancel()
        return
      }
      if (key === 'enter') {
        this.live.submit(this.editor.value)
        this.editor.set('')
        this.scroll = 0
        return
      }
      if (key === 'toggleEmma') return
    }
    if (key === 'toggleEmma') {
      if (this.live && this.live.stage !== 'ready') return
      return this.run('emma')
    }
    if (key === 'escape') {
      if (menu) this.editor.set('')
      else if (this.home) this.home = false
      else if (this.live?.playing) this.live.cancel()
      else if (this.live?.dismissPicker()) this.editor.set('')
      else if (this.live?.privateInput) this.editor.set('')
      else if (this.demo.playing) this.demo.cancel()
      else {
        this.live?.resetIntent()
        this.scroll = 0
      }
      this.selection = 0
      return
    }
    const wheel = key === 'wheelUp' || key === 'wheelDown'
    if (wheel || key === 'pageUp' || key === 'pageDown') {
      if (this.home || menu) return
      const delta = (key === 'pageUp' || key === 'wheelUp' ? 1 : -1) * (wheel ? 3 : this.pageSize)
      this.scroll = Math.max(0, Math.min(this.maxScroll, this.scroll + delta))
      return
    }
    if (this.live?.stage === 'choose' && !this.editor.value) {
      if (key === 'up' || key === 'down') {
        this.live.moveChoice(key === 'up' ? -1 : 1)
        this.scroll = 0
        return
      }
      if (key === 'enter') {
        this.live.enterChoice()
        this.scroll = 0
        return
      }
    }
    if (menu && (key === 'up' || key === 'down')) {
      const len = menu.length || 1
      this.selection = (this.selection + len + (key === 'up' ? -1 : 1)) % len
      return
    }
    if (key === 'tab') {
      if (menu) {
        const cmd = menu[this.selection]
        if (cmd) this.editor.set('/' + cmd[0])
        this.selection = 0
      } else if (!this.live || this.live.stage === 'ready') {
        this.setDetails('toggle')
      }
      return
    }
    if (key === 'enter') {
      const draft = this.editor.value.trimStart()
      const request = draft.trimEnd()
      if (!request) return
      const command = menu?.[this.selection]?.[0]
      // A description search or prefix is not an explicit request to discard a session.
      if (
        this.live &&
        command &&
        [
          'local',
          'chatgpt',
          'openrouter',
          'signout',
          'clear',
          'exit',
          'autonomous',
          'fullaccess',
        ].includes(command) &&
        request.toLowerCase() !== '/' + command &&
        !(
          ['chatgpt', 'openrouter'].includes(command) && request.toLowerCase() === '/use ' + command
        )
      ) {
        this.editor.set('/' + command)
        this.selection = 0
        this.notice = 'Enter to run /' + command + ' · Esc to cancel'
        return
      }
      if (menu && !command) {
        this.notice = 'No matching command'
        return
      }
      if (this.live) {
        if (
          this.live.playing &&
          (!command || !['stats', 'details', 'motion', 'orb', 'exit'].includes(command))
        ) {
          const action = this.live.displayControl(request)
          if (action) return this.runDisplay(action)
          this.notice = 'Velsa is working · Esc to stop'
          return
        }
        this.editor.set('')
        this.scroll = 0
        this.selection = 0
        if (command) {
          this.live.resetIntent()
          if (command !== 'home') this.home = false
          return this.run(command)
        }
        this.home = false
        let result: 'quit' | undefined
        const notice = this.live.submit(this.live.stage === 'ready' ? draft : request, (action) => {
          if (this.run(action.name, request, action) === 'quit') result = 'quit'
        })
        if (notice) this.notice = notice
        return result
      }
      const previous = this.demo.turns.at(-1)
      const action = menu ? undefined : matchDemoRequest(request, previous?.scenario)
      const name = command ?? action?.name
      const startsReply =
        !name || ['schedule', 'workspace', 'conflict', 'memory', 'help'].includes(name)
      if (this.demo.playing && startsReply) {
        this.notice = 'Still replying · Esc to stop'
        return
      }
      this.editor.set('')
      this.scroll = 0
      this.selection = 0
      if (name !== 'home') this.home = false
      if (name) return this.run(name, action ? request : undefined, action)
      this.demo.start(respond(request, previous))
      return
    }
    this.selection = 0
    this.notice = this.editor.edit(key, inputWidth) ?? ''
    if (this.editor.value) this.scroll = 0
  }
}
