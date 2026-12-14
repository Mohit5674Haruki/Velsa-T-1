export type DemoExample = 'workspace' | 'conflict' | 'schedule' | 'memory'
type Switch = 'on' | 'off' | 'toggle'
export type DemoAction =
  | { name: DemoExample | 'clear' | 'exit' | 'help' }
  | { name: 'emma' | 'motion' | 'stats' | 'details'; setting: Switch }
  | { name: 'orb'; setting: 'sixel' | 'text' | 'toggle' }

export function matchDemoRequest(text: string, previous?: DemoExample): DemoAction | undefined {
  const request = text
    .toLowerCase()
    .replace(/[?!.,।]+$/u, '')
    .trim()
  // This small dispatcher is for offline examples. Live tasks use the model in M2.
  if (/\b(?:don['’]?t|do not|never|mat)\b|मत/u.test(request)) return
  if (
    /^(?:please )?(?:exit|quit|close velsa|velsa band karo|वेल्सा बंद(?: करो)?)(?: please)?$/u.test(
      request,
    )
  ) {
    return { name: 'exit' }
  }
  if (
    /\b(?:clear (?:the )?(?:chat|conversation)|start (?:over|a new chat))\b|नई बातचीत/u.test(
      request,
    )
  )
    return { name: 'clear' }
  if (/\b(?:help|shortcuts|what can you do|madad)\b|मदद/u.test(request)) return { name: 'help' }

  const off = /\b(?:stop|pause|off|disable|hide|fold|collapse|band)\b|रोक|बंद|छिपा/u.test(request)
  const on = /\b(?:start|resume|on|enable|show|expand|chalu|dikhao)\b|चालू|शुरू|दिखा/u.test(request)
  const setting = off ? 'off' : on ? 'on' : 'toggle'
  if (/\b(?:motion|animation)\b|एनीमेशन|एनिमेशन/u.test(request)) return { name: 'motion', setting }
  if (/\b(?:stats|statistics|usage)\b|आँकड़े/u.test(request)) return { name: 'stats', setting }
  if (/\b(?:details|task list)\b|विवरण/u.test(request) && (on || off))
    return { name: 'details', setting }
  if (/\b(?:text orb|sixel|orb renderer)\b|ऑर्ब/u.test(request)) {
    return {
      name: 'orb',
      setting: request.includes('text') ? 'text' : request.includes('sixel') ? 'sixel' : 'toggle',
    }
  }
  if (/\b(?:deadlines?|schedule|reconcile)\b|समय सीमा|समय-सारणी/u.test(request))
    return { name: 'schedule' }
  if (/\b(?:emma|auto mode)\b|एम्मा/u.test(request)) {
    return {
      name: 'emma',
      setting: request.includes('auto mode') ? 'off' : setting === 'toggle' ? 'on' : setting,
    }
  }
  if (/\b(?:memories|memory|remember|preferences|yaad)\b|याद/u.test(request))
    return { name: 'memory' }

  const save = /\b(?:save|write)\b|सेव|सहेज/u.test(request)
  const yes = /^(?:yes|y|sure|do it|haan|han|हाँ|हां|जी)(?:\s+please)?$/u.test(request)
  const asksAboutConflict = /\b(?:conflicts?|file changed)\b|टकराव/u.test(request)
  if (asksAboutConflict || (previous === 'workspace' && (yes || save))) return { name: 'conflict' }
  if (
    /\b(?:tasks\.md|morning|daily plan|day|priorities|plan banao|yojana)\b|योजना/u.test(request)
  ) {
    return { name: 'workspace' }
  }
}
