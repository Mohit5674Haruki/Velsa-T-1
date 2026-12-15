import type { DemoExample } from './terminal/demo-request.js'
import { split } from './terminal/text.js'

export type Work = {
  summary: string
  steps: string[]
  expanded?: boolean
  warning?: boolean
}
export type Turn = {
  user: string
  reply: string
  response?: { original: string; display: string; speech: string }
  work?: Work
  preview?: boolean
  scenario?: DemoExample
}

// Fixtures belong to the offline demo. They have no file, network or memory access.
export function example(action: DemoExample): Turn {
  switch (action) {
    case 'workspace':
      return {
        scenario: 'workspace',
        user: 'Plan my morning from tasks.md.',
        work: {
          summary: 'Read tasks.md · 4 tasks',
          steps: [
            'Send the invoice before noon',
            'Review the design',
            'Book an appointment',
            'Organize photos',
          ],
        },
        reply:
          'Sir, I’d send the invoice first. It’s due at noon.\n\n1. Send the invoice\n2. Review the design\n3. Book the appointment\n\nThe photos can wait. Shall I save this to today.md?',
      }
    case 'conflict':
      return {
        scenario: 'conflict',
        user: 'Save that plan.',
        work: {
          summary: 'Edit paused · today.md changed',
          warning: true,
          steps: [
            'The draft was based on an earlier version.',
            '+ 10:30  Dentist appointment',
            'No changes saved.',
          ],
        },
        reply:
          'Sir, someone added an appointment after you reviewed the plan. I left the file alone. Shall I show you the difference?',
      }
    case 'schedule':
      return {
        scenario: 'schedule',
        user: 'Check the deadlines across all 18 project plans.',
        work: {
          summary: '18 plans reviewed · 2 conflicts',
          steps: [
            'Compare the review dates in all 18 plans.',
            'Trace both delays to the design review.',
            'Check the proposed Tuesday slot against the release date.',
          ],
        },
        reply:
          'Both deadlines depend on the same design review, sir. Moving it to Tuesday gives the team an extra day without delaying the release.',
      }
    case 'memory':
      return {
        scenario: 'memory',
        user: '/memory',
        work: {
          summary: 'Sample memory · 2 preferences',
          expanded: true,
          steps: ['Daily plans  ·  Three priorities', 'Language     ·  Match your message'],
        },
        reply: 'These are examples, sir. Nothing you type here is saved.',
      }
  }
}

const localizedReplies = {
  hindi: {
    workspace:
      'जी सर। पहले दोपहर से पहले इनवॉइस भेजिए, फिर डिज़ाइन देखिए और अपॉइंटमेंट बुक कीजिए। क्या मैं यह नमूना योजना सेव करने का प्रयास करूँ?',
    conflict: 'सर, इस डेमो में फ़ाइल बदल गई थी। मैंने कोई बदलाव सेव नहीं किया। क्या आप अंतर देखना चाहेंगे?',
    schedule:
      'सर, दोनों समय सीमाएँ एक ही डिज़ाइन समीक्षा पर निर्भर हैं। समीक्षा मंगलवार को करने से एक दिन मिल जाएगा।',
    memory: 'जी सर, ये सिर्फ़ नमूना प्राथमिकताएँ हैं। इस सत्र की जानकारी सेव नहीं होती।',
    followUp: 'सर, नया अपॉइंटमेंट 10:30 बजे है। डिज़ाइन समीक्षा 11 बजे रख सकते हैं।',
    fallback: 'जी सर। मैं इस डेमो में दिन की योजना बना सकती हूँ या समय सीमाएँ देख सकती हूँ।',
  },
  hinglish: {
    workspace:
      'Sir, pehle noon se pehle invoice bhejiye, phir design review aur appointment. Kya main sample plan save karne ki koshish karoon?',
    conflict:
      'Sir, demo mein file badal gayi thi. Maine kuch save nahi kiya. Kya difference dikha doon?',
    schedule:
      'Sir, dono deadlines ek hi design review par depend karti hain. Tuesday ko review karenge toh ek din mil jayega.',
    memory: 'Sir, yeh sample preferences hain. Is session ki baatein save nahi hoti hain.',
    followUp: 'Sir, naya appointment 10:30 baje hai. Design review 11 baje rakh sakte hain.',
    fallback: 'Ji sir. Is demo mein main din ki planning ya deadlines check kar sakti hoon.',
  },
}
function language(text: string) {
  if (/[\u0900-\u097f]/u.test(text)) return 'hindi'
  if (/\b(?:haan|kaise|kya|namaste|batao|aaj|kal|mera|karo|hai|banao|dikhao)\b/i.test(text))
    return 'hinglish'
}

export function exampleFor(name: DemoExample, user?: string): Turn {
  const turn = example(name)
  const locale = user && language(user)
  return {
    ...turn,
    user: user ?? turn.user,
    reply: locale ? localizedReplies[locale][name] : turn.reply,
  }
}

export function respond(text: string, previous?: Turn): Turn {
  const locale = language(text)
  const followUp =
    previous?.scenario === 'conflict' &&
    /^(?:yes|haan|हाँ|हां|sure|show (?:me )?the differenc(?:e|es)|dikhao|अंतर दिखाओ)[.!?। ]*$/iu.test(
      text,
    )
  if (followUp) {
    return {
      user: text,
      reply: locale
        ? localizedReplies[locale].followUp
        : 'The new appointment is at 10:30. I’d move the design review to 11, sir.',
    }
  }
  return {
    user: text,
    reply: locale
      ? localizedReplies[locale].fallback
      : 'I’m here, sir. In this demo I can plan your morning, check project deadlines or show sample memories.',
  }
}

export class Demo {
  readonly turns: Turn[] = []
  private pending: string[] = []
  get playing() {
    return this.pending.length > 0
  }

  start(turn: Turn) {
    this.pending = split(turn.reply)
    this.turns.push({ ...turn, reply: '' })
    if (this.turns.length > 60) this.turns.shift()
    this.tick()
  }
  tick() {
    if (!this.playing) return
    this.turns.at(-1)!.reply += this.pending.splice(0, 3).join('')
  }
  cancel() {
    if (!this.playing) return
    this.pending = []
    this.turns.at(-1)!.reply += '  ·  Stopped'
  }
  clear() {
    this.turns.length = 0
    this.pending = []
  }
}
