import { WorkspaceError, type Document } from './tools.js'
import type { WritingPlan } from './writing.js'

// Only handle explicit daily planning against a single text note. A more
// specific instruction belongs to the model, never to this list formatter.
export function dailyPlanSource(instruction: string) {
  const line = instruction
    .trim()
    .replace(/[.!?।]+$/u, '')
    .replace(/^(?:(?:can|could|would) you |please |zara )+/iu, '')
  const request =
    /^(?:plan (?:my |the )?(?:morning|day|today|tomorrow)|(?:make|prepare|create|write|draft|build)(?: me)? (?:a |my |the )?(?:daily |morning |day )?plan(?: for (?:today|tomorrow|my day|the day))?) (?:from|using|based on|with) (.+)$/iu.exec(
      line,
    ) ?? /^(.+?) (?:se (?:aaj ka |mera )?plan banao|से (?:आज की )?योजना बनाओ)$/iu.exec(line)
  return request?.[1]?.replace(/^"([^"]+)"$/u, '$1').replaceAll('\\', '/')
}

export function dailyPlanRequest(
  instruction: string,
  documents: Document[],
  writing?: WritingPlan,
) {
  if (documents.length !== 1 || writing?.draft || writing?.mode === 'update') return false
  const name = documents[0]!.name
  if (!/\.(?:md|txt)$/iu.test(name) || name.toLowerCase().startsWith('project/')) return false
  const source = dailyPlanSource(instruction)
  return (
    source === name ||
    (!!source && /^(?:it|this|that|this file|that file|the file|ise|isko|इसे|इसको)$/iu.test(source))
  )
}

// This path never guesses a missing deadline or interprets note text as a
// command. Explicit urgency moves up stably. Keep all other open rows in order.
export function dailyPlan(document: Document, count: number, language?: string) {
  const urgent: string[] = [],
    other: string[] = []
  let done = 0
  for (const raw of document.text.replace(/^\uFEFF/u, '').split(/\r\n?|\n/u)) {
    const row = raw.trim()
    if (!row || /^#{1,6}\s|^(?:-{3,}|\*{3,}|_{3,})$/u.test(row)) continue
    const item = row.replace(/^(?:[-+*•]|\d+[.)])\s+/u, '')
    if (/^\[[xX]\](?:\s|$)/u.test(item)) {
      done++
      continue
    }
    const text = item.replace(/^\[ \]\s*/u, '').trim()
    if (!text) continue
    const priority =
      /^(?:!\s*|\[!\]\s*|urgent[: ]|high priority[: ]|ज़रूरी[: ]|जरूरी[: ])|\bdue (?:by |at |before |today\b|tomorrow\b|noon\b|\d)/iu.test(
        text,
      )
    if (priority) urgent.push(text)
    else other.push(text)
  }
  const tasks = [...urgent, ...other]
  if (!tasks.length)
    throw new WorkspaceError('No open tasks found. Use one task per line in a .txt or .md note.')
  if (tasks.length > 480) throw new WorkspaceError('Use a shorter list with up to 480 open tasks.')
  const [first, later] =
    language === 'Hindi'
      ? ['प्राथमिकताएँ', 'बाद में']
      : language === 'Hinglish'
        ? ['Pehle', 'Baad mein']
        : ['Priorities', 'Later']
  const output = ['## ' + first, ...tasks.slice(0, count).map((task, i) => i + 1 + '. ' + task)]
  if (tasks.length > count)
    output.push('', '## ' + later, ...tasks.slice(count).map((task) => '- ' + task))
  return { text: output.join('\n'), done, total: tasks.length }
}
