// Speech is a derived view. Never use these substitutions for display or model history.
const small =
  'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(
    ' ',
  )
const tens = 'zero ten twenty thirty forty fifty sixty seventy eighty ninety'.split(' ')
const hindi = (
  'शून्य एक दो तीन चार पाँच छह सात आठ नौ दस ग्यारह बारह तेरह चौदह पंद्रह सोलह सत्रह अठारह उन्नीस ' +
  'बीस इक्कीस बाईस तेईस चौबीस पच्चीस छब्बीस सत्ताईस अट्ठाईस उनतीस तीस इकतीस बत्तीस तैंतीस चौंतीस पैंतीस छत्तीस सैंतीस अड़तीस उनतालीस ' +
  'चालीस इकतालीस बयालीस तैंतालीस चवालीस पैंतालीस छियालीस सैंतालीस अड़तालीस उनचास पचास इक्यावन बावन तिरपन चौवन पचपन छप्पन सत्तावन अट्ठावन उनसठ ' +
  'साठ इकसठ बासठ तिरसठ चौंसठ पैंसठ छियासठ सड़सठ अड़सठ उनहत्तर सत्तर इकहत्तर बहत्तर तिहत्तर चौहत्तर पचहत्तर छिहत्तर सतहत्तर अठहत्तर उन्नासी ' +
  'अस्सी इक्यासी बयासी तिरासी चौरासी पचासी छियासी सतासी अट्ठासी नवासी नब्बे इक्यानवे बानवे तिरानवे चौरानवे पचानवे छियानवे सत्तानवे अट्ठानवे निन्यानवे'
).split(' ')
const enScale = new Map([
  [1e12, 'trillion'],
  [1e9, 'billion'],
  [1e6, 'million'],
  [1000, 'thousand'],
  [100, 'hundred'],
])
const hiScale = new Map([
  [1e7, 'करोड़'],
  [1e5, 'लाख'],
  [1000, 'हज़ार'],
  [100, 'सौ'],
])
function integer(n: number, hi: boolean): string {
  if (n < 100) {
    if (hi) return hindi[n]!
    if (n < 20) return small[n]!
    return tens[Math.floor(n / 10)]! + (n % 10 ? '-' + small[n % 10] : '')
  }
  for (const [size, unit] of hi ? hiScale : enScale) {
    if (n >= size)
      return (
        integer(Math.floor(n / size), hi) +
        ' ' +
        unit +
        (n % size ? ' ' + integer(n % size, hi) : '')
      )
  }
  return String(n)
}

function numberWords(value: string, hi: boolean) {
  const [whole = '0', fraction] = value.replaceAll(',', '').split('.')
  const digits = (s: string) => Array.from(s, (d) => integer(Number(d), hi)).join(' ')
  const name = whole.length > 15 || /^0\d/.test(whole) ? digits(whole) : integer(Number(whole), hi)
  return name + (fraction ? (hi ? ' दशमलव ' : ' point ') + digits(fraction) : '')
}

const symbols: Record<string, [string, string]> = {
  '+': ['plus', 'जमा'],
  '-': ['minus', 'माइनस'],
  '−': ['minus', 'माइनस'],
  '*': ['times', 'गुणा'],
  '×': ['times', 'गुणा'],
  '/': ['divided by', 'बटा'],
  '÷': ['divided by', 'बटा'],
  '=': ['equals', 'बराबर'],
  '^': ['to the power of', 'की घात'],
  '<': ['less than', 'से कम'],
  '>': ['greater than', 'से अधिक'],
  '≤': ['less than or equal to', 'से कम या बराबर'],
  '≥': ['greater than or equal to', 'से अधिक या बराबर'],
  '²': ['squared', 'वर्ग'],
  '³': ['cubed', 'घन'],
  '√': ['square root of', 'वर्गमूल'],
  '&': ['and', 'और'],
  '→': ['to', 'से'],
  '≈': ['approximately', 'लगभग'],
}
const currencies: Record<string, [string, string, string]> = {
  '₹': ['rupee', 'rupees', 'रुपये'],
  $: ['dollar', 'dollars', 'डॉलर'],
  '€': ['euro', 'euros', 'यूरो'],
  '£': ['pound', 'pounds', 'पाउंड'],
}
const abbreviations: Record<string, string> = {
  'e.g.': 'for example',
  'i.e.': 'that is',
  'Dr.': 'Doctor',
  'Mr.': 'Mister',
  'Mrs.': 'Missus',
  'Prof.': 'Professor',
  'etc.': 'etcetera',
  'vs.': 'versus',
}
const months = [
  'January February March April May June July August September October November December'.split(
    ' ',
  ),
  'जनवरी फ़रवरी मार्च अप्रैल मई जून जुलाई अगस्त सितंबर अक्टूबर नवंबर दिसंबर'.split(' '),
]

function dateWords(value: string, hi: boolean) {
  const parts = value.split(/[-/]/).map(Number)
  const [year, month, day] = value[4] === '-' ? parts : parts.reverse()
  if (
    !year ||
    !month ||
    !day ||
    month > 12 ||
    day > new Date(Date.UTC(year, month, 0)).getUTCDate()
  )
    return value
  return integer(day, hi) + ' ' + months[hi ? 1 : 0]![month - 1] + ' ' + integer(year, hi)
}

export function speakSentence(source: string) {
  const hi = /[\u0900-\u097f]/.test(source)
  const lang = hi ? 1 : 0
  const words = (s: string) => numberWords(s, hi)
  const text = source
    .replace(/[०-९]/gu, (d) => String(d.charCodeAt(0) - 0x966))
    .replace(/\[([^\]\n]+)\]\(https?:\/\/[^)\s]+\)/gi, '$1')
    .replace(/\bhttps?:\/\/[^\s<>()]+/gi, (url) => {
      const suffix = url.match(/[.,!?:;।]+$/u)?.[0] ?? ''
      try {
        return (
          new URL(url).hostname.replaceAll('.', hi ? ' डॉट ' : ' dot ') +
          (hi ? ' का लिंक' : ' link') +
          suffix
        )
      } catch {
        return (hi ? 'लिंक' : 'link') + suffix
      }
    })
    .replace(
      /(?:^|\s)(?:[a-z]:[\\/]|\.{0,2}\/|[a-z_][\w.-]+[\\/])(?:[\p{L}\p{M}\d_.-]+[\\/])*([\p{L}\p{M}\d_-]+(?:\.\w+)*)/giu,
      (_m, name: string) => ' ' + name.replaceAll('.', hi ? ' डॉट ' : ' dot '),
    )
    .replace(/^\s*(?:#{1,6}\s+|[-*+•]\s+|>\s+)|`+|\*\*|__|~~/g, '')
    .replace(/(^|\s)[*_]([^\s*_][^*_]*?)[*_](?=\s|[,.!?।]|$)/gu, '$1$2')
    .replace(
      /\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier}|\u200D\p{Extended_Pictographic})*/gu,
      ' ',
    )
    .replace(/\b(?:e\.g|i\.e|Dr|Mr|Mrs|Prof|etc|vs)\./g, (s) => abbreviations[s]!)
    .replace(/\b(?:AI|API|CPU|GPU|URL|USB|HTML|PDF|CLI|SQL|HTTP|JSON|GB|MB|SSD)\b/g, (s) =>
      s.split('').join(' '),
    )
    .replace(/\b(?:\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{4})\b/g, (s) => dateWords(s, hi))
    .replace(
      /\b([01]?\d|2[0-3]):([0-5]\d)(?:\s*([ap])\.?m\b)?/gi,
      (_m, h: string, m: string, period?: string) => {
        const hour = integer(Number(h), hi)
        const minutes = Number(m)
          ? ' ' + (!hi && m[0] === '0' ? 'oh ' : '') + integer(Number(m), hi)
          : ''
        return (
          hour +
          (hi && minutes ? ' बजकर' : '') +
          minutes +
          (hi ? (minutes ? ' मिनट' : ' बजे') : !period && !minutes ? " o'clock" : '') +
          (period ? ' ' + period.toUpperCase() + ' M' : '')
        )
      },
    )
    .replace(
      /(?<=[\d\)])\s*([+\-−*×/÷=^<>≤≥≈])\s*(?=[(\d]|-\d)/gu,
      (_m, op: string) => ' ' + symbols[op]![lang] + ' ',
    )
    .replace(
      /(?<=[a-z\d])\s*([+=×÷≤≥≈])\s*(?=[a-z\d])/giu,
      (_m, op: string) => ' ' + symbols[op]![lang] + ' ',
    )
    .replace(
      /\b([a-z])\s*([*^/])\s*(?=\d|[a-z]\b)/giu,
      (_m, v: string, op: string) => v + ' ' + symbols[op]![lang] + ' ',
    )
    .replace(/[²³√&→]/gu, (s) => ' ' + symbols[s]![lang] + ' ')
    .replace(/(^|\s)-(?=\d)/g, hi ? ' माइनस ' : ' minus ')
    .replace(
      /(?:([₹$€£])\s*)?(\d+(?:,\d{2,3})*(?:\.\d+)?)(\s*%)?/gu,
      (match: string, currency: string | undefined, n: string, percent: string | undefined) => {
        const unit = currency ? currencies[currency]![hi ? 2 : Number(n) === 1 ? 0 : 1] : undefined
        return (
          (/^\s/.test(match) ? ' ' : '') +
          words(n) +
          (unit ? ' ' + unit : '') +
          (percent ? (hi ? ' प्रतिशत' : ' percent') : '')
        )
      },
    )
    .replace(/\s+/g, ' ')
    .replace(/\s+([.,!?।])/gu, '$1')
    .trim()
  if (!text) return ''
  return (
    text[0]!.toUpperCase() + text.slice(1) + (/[.!?।…]([”"'])?$/.test(text) ? '' : hi ? '।' : '.')
  )
}
