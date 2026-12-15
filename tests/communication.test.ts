import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ResponseStream, processResponse } from '../src/core/response.js'
import { IntentRouter } from '../src/core/intents.js'
import { LiveChat } from '../src/core/live-chat.js'
import { Session } from '../src/terminal/session.js'
import { ChatGPT } from '../src/providers/chatgpt.js'
import { OpenRouter } from '../src/providers/openrouter.js'
import { planWorkspace } from '../src/workspace/tools.js'
import { openMemory } from '../src/memory/memory.js'

await test('separate original, terminal and spoken views for normal conversation', () => {
  const original = '**Your battery is at 85%.**'
  assert.deepEqual(processResponse(original), {
    original,
    display: 'Your battery is at 85%.',
    speech: 'Your battery is at eighty-five percent.',
  })
  assert.equal(
    processResponse('## Status\nIt is *ready*, sir.').display,
    'Status\nIt is ready, sir.',
  )
  assert.equal(processResponse(original, true).display, original)
  assert.equal(processResponse('Hello\x1b[2J').display.includes('\x1b'), false)
})

await test('speech handles Indian groupings, math, times, links, paths and pauses', () => {
  for (const [input, expected] of [
    ['2 + 2 = 4', 'Two plus two equals four.'],
    ['₹1,500', 'One thousand five hundred rupees.'],
    ['₹1,25,000', 'One hundred twenty-five thousand rupees.'],
    ['8 / 2 = 4', 'Eight divided by two equals four.'],
    ['-5 + 2 = -3', 'Minus five plus two equals minus three.'],
    ['I saved $3.50.', 'I saved three point five zero dollars.'],
    ['Dr. Roy uses an API.', 'Doctor Roy uses an A P I.'],
    ['14/12/2026 at 9:05 PM', 'Fourteen December two thousand twenty-six at nine oh five P M.'],
    ['2026-12-14', 'Fourteen December two thousand twenty-six.'],
    ['See https://example.org/a?x=1.', 'See example dot org link.'],
    ['Read C:\\Work\\Report.md', 'Read Report dot md.'],
    ['See [this guide](https://example.org/a) 😊', 'See this guide.'],
    ['बैटरी ८५% है।', 'बैटरी पचासी प्रतिशत है।'],
    ['आज ₹1,500 मिले।', 'आज एक हज़ार पाँच सौ रुपये मिले।'],
    ['Sir, battery 85% hai.', 'Sir, battery eighty-five percent hai.'],
  ] as const)
    assert.equal(processResponse(input).speech, expected, input)
})

await test('single UTF-16 units and arbitrary splits preserve fences, tables, formulas and sentences', () => {
  const raw = [
    '**Ready.** Next is 3.14.',
    '```ts',
    'const KeepMe = "**Raw**";',
    '```',
    '| A | **B** |',
    'x ** 2 = 4',
    '`Foo_Bar()` 😊',
    'ठीक है।',
  ].join('\r\n')
  const full = processResponse(raw)
  assert.equal(full.original, raw)
  assert.equal(full.display, raw.replaceAll('\r\n', '\n').replace('**Ready.**', 'Ready.'))
  assert.match(full.speech, /Ready\. Next is three point one four\. Code shown on screen\./)
  assert.doesNotMatch(full.speech, /KeepMe|Raw|`/)
  for (const size of [1, 2, 3, 5, 11, 23]) {
    const spoken: string[] = []
    const stream = new ResponseStream((s) => spoken.push(s))
    for (let i = 0; i < raw.length; i += size) stream.push(raw.slice(i, i + size))
    assert.deepEqual(stream.finish(), full)
    assert.deepEqual(stream.finish(), full)
    assert.equal(spoken.join(' '), full.speech)
  }
  assert.equal(processResponse('~~~js\nx()').speech, 'Code shown on screen.')
})

await test('speech releases sentences before completion and waits for split decimals', () => {
  const spoken: string[] = []
  const r = new ResponseStream((s) => spoken.push(s))
  r.push('Done. Dr. Roy paid ₹3.')
  assert.deepEqual(spoken, ['Done.'])
  r.push('5 today. Next')
  assert.deepEqual(spoken, ['Done.', 'Doctor Roy paid three point five rupees today.'])
  r.finish()
  assert.equal(spoken[2], 'Next.')
})

await test('command slots handle case, order, spelling, Hindi and Hinglish', () => {
  for (const input of [
    'enable emma',
    'turn on emma',
    'emma on',
    'emaa chalu karo',
    'switch to emma mode',
    'can you activate emma',
    'ENabel EmMa!',
    'एम्मा चालू करो',
    'Velsa, please turn Emma on.',
  ]) {
    assert.deepEqual(
      new IntentRouter().route(input),
      { kind: 'controls', actions: [{ name: 'emma', setting: 'on' }] },
      input,
    )
  }
  for (const [input, name] of [
    ['shwo stats', 'stats'],
    ['मॉडल बदलो', 'model'],
    ['pause animaton', 'motion'],
    ['आँकड़े दिखाओ', 'stats'],
    ['reasoning effort high', 'high'],
    ['विवरण दिखाओ', 'details'],
    ['use instant', 'quick'],
    ['open the model picker', 'model'],
    ['check my limits', 'limits'],
  ] as const) {
    const result = new IntentRouter().route(input)
    assert.ok(result.kind === 'controls', input)
    assert.equal(result.actions[0]?.name, name)
  }
})

await test('clarifications expire, and instructions inside conversation never toggle settings', () => {
  const router = new IntentRouter()
  assert.equal(router.route('Emma').kind, 'clarify')
  assert.deepEqual(router.route('on'), {
    kind: 'controls',
    actions: [{ name: 'emma', setting: 'on' }],
  })
  assert.deepEqual(router.route('turn it off'), {
    kind: 'controls',
    actions: [{ name: 'emma', setting: 'off' }],
  })
  assert.equal(router.route('set reasoning').kind, 'clarify')
  assert.deepEqual(router.route('high'), { kind: 'controls', actions: [{ name: 'high' }] })
  for (const input of [
    'Emma on?',
    'enable and disable emma',
    'Emma on off',
    'do not enable Emma',
    'emma mat chalu karo',
    'एम्मा चालू मत करो',
    'why enable emma?',
    'he said "enable Emma"',
    '`emma on`',
    'example:\nEmma on',
    'is Emma on?',
    'Emma is off',
    'if I say exit',
    'change the model of the car',
    'turn it on',
    'full access',
    'enabel full access',
    'show full access',
    'enable full access?',
    'forget something then exit',
  ]) {
    assert.notEqual(router.route(input).kind, 'controls', input)
  }
  assert.equal(planWorkspace('First think then explain this'), undefined)
  assert.equal(planWorkspace("Don't read File.md")?.kind, 'blocked')
  assert.equal(router.route('search memory').kind, 'clarify')
  assert.deepEqual(router.route('enable full access'), {
    kind: 'search',
    area: 'memory',
    query: 'enable full access',
  })
  assert.equal(router.route('give me a quick inventory of my workspace files').kind, 'assist')
  assert.match(router.propose('list_workspace'), /yes or no/)
  assert.deepEqual(router.route('haan'), { kind: 'controls', actions: [{ name: 'workspace' }] })
  assert.match(router.propose('list_project'), /yes or no/)
  router.reset()
  assert.equal(router.route('yes').kind, 'request')
})

await test('tool arguments retain spelling, names and quoted step separators', () => {
  for (const [input, expected] of [
    ['raed "My Case.md"', 'read "My Case.md"'],
    ['serach workspce for MyTopic', 'search workspace for MyTopic'],
    ['कोड में FooBar खोजो', 'search code for FooBar'],
    ['memory mein Coffee dhundo', 'search memory for Coffee'],
    ['CodeX yaad rakho', 'remember that CodeX'],
    ['please remember that My name is mIxEd', 'remember that My name is mIxEd'],
    ['मेमोरी 3 को Purple कर दो', 'correct memory 3 to Purple'],
    ['chatgpt pe switch karo', 'use chatgpt'],
    ['मेरी फाइलें दिखाओ', 'show workspace'],
  ] as const)
    assert.deepEqual(new IntentRouter().route(input), { kind: 'request', text: expected }, input)
  assert.deepEqual(planWorkspace('read "Now then Later.md"', true), {
    kind: 'read',
    names: ['Now then Later.md'],
  })
  assert.equal(planWorkspace('files dikhao phir raed Case.md', true)?.kind, 'sequence')
  assert.equal(planWorkspace('list files then read Case.md')?.kind, 'blocked')
  assert.equal(planWorkspace('list files then enable full access', true)?.kind, 'blocked')
  assert.equal(planWorkspace('list files then read ../Hidden.md', true)?.kind, 'blocked')
})

const tick = () => new Promise<void>((resolve) => setImmediate(resolve))
for (const plan of [true, false]) {
  await test(
    (plan ? 'ChatGPT' : 'OpenRouter') +
      ' shares identity and raw history, isolates model proposals and runs local tools offline',
    async () => {
      const calls: string[] = []
      const memory = openMemory(true)
      const request: typeof fetch = async (url, init) => {
        if (String(url).includes('/models'))
          return Response.json(
            plan
              ? {
                  models: [
                    {
                      slug: 'fixture',
                      visibility: 'list',
                      supported_reasoning_levels: [{ effort: 'high' }],
                    },
                  ],
                }
              : {
                  data: [
                    {
                      id: 'test/model:free',
                      pricing: { prompt: '0', completion: '0' },
                      context_length: 16000,
                      architecture: { input_modalities: ['text'], output_modalities: ['text'] },
                      supported_parameters: ['tools', 'reasoning'],
                    },
                  ],
                },
          )
        const body = String(init?.body)
        calls.push(body)
        const chunks = body.includes('Classify the requested')
          ? body.includes('stay still')
            ? ['motion', '_off']
            : ['enable full access']
          : ['**Your bat', 'tery is at 8', '5%.**']
        const events = chunks.map((delta) =>
          plan
            ? { type: 'response.output_text.delta', delta }
            : { choices: [{ delta: { content: delta } }] },
        )
        const end = plan ? { type: 'response.completed' } : { choices: [{ finish_reason: 'stop' }] }
        return new Response(
          [...events, end].map((e) => 'data: ' + JSON.stringify(e) + '\n\n').join('') +
            (plan ? '' : 'data: [DONE]\n\n'),
          { headers: { 'content-type': 'text/event-stream' } },
        )
      }
      const chat = new LiveChat(
        () => {},
        (key) => new OpenRouter(key, request),
        undefined,
        () =>
          new ChatGPT(
            async () => ({ access: 'fixture', expiresAt: Date.now() + 3600000 }),
            request,
          ),
        true,
        undefined,
        memory,
      )
      const session = new Session(true, 9, chat)
      function send(text: string) {
        session.editor.set(text)
        session.handle('enter', 70)
      }
      try {
        chat.startWith(plan ? undefined : 'local-fixture-for-test', false, plan)
        await tick()
        send('1')
        send('emaa chalu karo and shwo stats')
        assert.ok(chat.emma && session.stats)
        send('enable emma')
        assert.ok(chat.emma)
        send('turn it off')
        assert.equal(chat.emma, false)
        send('please remember that my name is CaseName')
        send('memory dikhao')
        assert.match(chat.turns.at(-1)!.reply, /CaseName/)
        send('remember my password is privateFixture')
        assert.doesNotMatch(JSON.stringify(chat.turns), /privateFixture/)
        send('enabel full access')
        assert.equal(chat.fullAccess, false)
        assert.equal(calls.length, 0)
        send('Ordinary question')
        await tick()
        assert.match(calls[0]!, /Address the user naturally as sir/)
        assert.match(calls[0]!, /plain conversational text/)
        assert.equal(chat.turns.at(-1)?.reply, 'Your battery is at 85%.')
        assert.equal(chat.turns.at(-1)?.response?.speech, 'Your battery is at eighty-five percent.')
        send('What did you say?')
        await tick()
        assert.match(calls[1]!, /\*\*Your battery is at 85%\.\*\*/)
        send('make the orb stay still')
        await tick()
        assert.doesNotMatch(calls[2]!, /Ordinary question|CaseName|battery/)
        assert.equal(session.motion, true)
        assert.match(chat.turns.at(-1)!.reply, /yes or no/)
        send('yes')
        assert.equal(session.motion, false)
        send('make the orb more subtle')
        await tick()
        assert.equal(chat.fullAccess, false)
        assert.match(chat.turns.at(-1)!.reply, /Which terminal setting/)
        assert.equal(calls.length, 4)
      } finally {
        chat.cancel()
        memory.close()
      }
    },
  )
}
