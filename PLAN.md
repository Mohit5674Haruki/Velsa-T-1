# Velsa v0.1 · First usable version

**Version 0.1.0 · 15 December 2026**  
Only project root — `C:\Users\mohit\OneDrive\Desktop\velsa -1`. Start fresh. Both earlier projects stay untouched.

## How Mohit asks for work

Mohit types what he wants in English, Hindi or Hinglish. Velsa understands the request, uses the available tools, asks a short question if something important is unclear and verifies the result. Slash commands are optional shortcuts. Every supported task must be possible without one. “Plan my morning from tasks.md”, “कल की योजना बनाओ” and “Is plan ko today.md mein save karo” should work conversationally. “Yes, save it” approves only the exact pending preview. Voice input comes later.

## M7 · First usable Windows release · 15 December 2026

Launch `.\velsa.cmd`. Without a saved provider, start with local tools. Try **Remember that I prefer two priorities in my daily plans**, reopen the application and ask **Plan my day from Tasks.md and save it as Today.md**. The offline organizer uses list rules. A connected model can propose a more flexible plan after separate sharing approval. Review each diff before saving. [Quick start](./START-HERE.txt) and [guide](./README.md).

The release rehearsal used separate processes, real SQLite and disposable Windows workspaces. Simulated ChatGPT and OpenRouter responses covered interruptions and recovery. Account eligibility, live model quality and personal sign-in still require a live account check. The original product scenarios below document the design direction.

## M6 · Editing checkpoint · 15 December 2026

Velsa previews one UTF-8 .txt or .md workspace file at a time. Create a note, edit a line, replace a unique phrase or revise specific parts of a preview. Review the exact diff, approve once and check the verified result. Full Access still expands reading only. A disposable terminal walkthrough confirmed that an external change invalidates the preview and preserves the newer text. See [the editing guide](./README.md) for the replay, limits and recovery behavior.

## M5.6 · Communication checkpoint · 14 December 2026

Live conversation has one shared identity across providers. Common controls and read-only tools are interpreted locally, including short follow-ups in English, Hindi and Hinglish. A narrow model-assisted path can propose display changes and local file listings. The next user turn must confirm the proposal. File sharing still requires its own approval. Keep private input, retrieved content, model replies and user commands separate.

Preserve original replies. Derive terminal prose and incremental speech text independently. Speech output is preparation for later synthesis. Voice capture, playback and M6 edits are outside this checkpoint. See [the current controls](./README.md) and [offline verification](./CODING-PLAN.md). The longer scenarios below describe the product direction.

## The first session worth shipping

Open a terminal, type `velsa`, and check the active connection. Tell Velsa how you like your daily plans. Close it, come back tomorrow and ask it to read a list of tasks and make a plan. You should recognize its voice, see what it remembered, inspect the proposed changes and know exactly what it saved.

A possible interaction once you have saved a preference for three priorities and added four tasks to `tasks.md` follows.

```text
  velsa   /   workspace                       Using ChatGPT plan

  You    Make a plan for today from tasks.md.

  Velsa  Three priorities, sir. I put the invoice first
         because it's due at noon. I left the fourth task in
         a separate section so it doesn't disappear.

         + today.md                              new file
         + 1. Send the invoice before noon
         + 2. Review the design
         + 3. Book the appointment
         +
         + Later
         + Organize photos

         [Y] Save     [N] Cancel     [E] Request changes
```

This is a design sketch. The connection label reflects the active method. Velsa confirms the save only after checking the file.

## Proposed defaults to try together

- **Personality.** Use the interview decisions and review the samples below before coding.
- **Terminal.** An interactive terminal with scrollable history, expandable work sections and a searchable slash menu. See round 6 for design details.
- **Memory.** Automatically retain useful details and decisions from conversations in local memory. Use importance to decide how long to keep them. Give Mohit direct control through `/memory`.
- **Files.** Give Velsa a dedicated `workspace\` inside `velsa -1` for user documents. Limit both reading and editing to that area. Keep app code, credentials, settings and the memory database out of file tools. Show the proposed change before every write. Begin with text files.
- **Later.** Voice, wake-up, automatic startup, general command execution and broader computer control each need their own design and tests.

## Build order and evidence

Work through one row at a time. At each checkpoint, record what was actually tried, what passed and what failed. Show the result in the terminal for a hands-on check before expanding scope. The table records the original acceptance goals. See CODING-PLAN.md for the dated results.

| Step | What we build | What earns a pass |
| --- | --- | --- |
| 1. Experience | Sketch the first launch, ordinary chat, an error and an edit. Write sample replies to a greeting, a bad idea and a failed action. | You like the layout and recognize Velsa across the replies. Check narrow and wide windows. |
| 2. Conversation | Build OpenRouter chat with streaming replies, follow-ups and cancellation. Try ChatGPT sign-in separately as early as possible. | A real two-turn chat keeps context. Interrupt mid-reply and ask another question. A missing key or lost connection leaves a usable prompt. Record each connection's actual status. |
| 3. Memory | Add automatic recall, importance-based retention, occasional review and `/memory` controls. SQLite is the proposed local store. | Mention a preference naturally, restart and see it applied. Correct it, restart and check again. Delete it, run a review and confirm it stays forgotten. |
| 4. File understanding | Let Velsa list, search and read text in the workspace. | Answer a question using two sample files. Report a missing file accurately. Refuse paths outside the workspace, including Windows junctions and links. |
| 5. Editing | Connect a short sequence of actions — inspect, propose, ask, save and verify. | Create a note, revise one line and preserve the rest. Reject an edit and compare the original bytes. Change a file while its preview is open and require a fresh preview. |
| 6. Daily use | Run the full example above with each working connection from a fresh launch. | Restart between saving the preference and making the plan. Check the written file manually. Repeat with cancellation and a failed save. Verify there are no duplicate edits or false success messages. |

## How the parts fit

Start with one Windows terminal app. The terminal handles input and display. One conversation controller supplies Velsa's identity, recent messages and relevant memory, then handles replies and tool requests. A connection module translates requests for each supported login method. Local code alone performs validated file and memory actions. This keeps the same personality and rules when switching connections.

- **Connections.** Start with an OpenRouter API key. Prefer ChatGPT plan usage once verified. Test [Sign in with ChatGPT](https://developers.openai.com/siwc/quickstart) for this private app and account. Eligible Plus and Pro users can authorize plan usage in participating apps. Private client access is limited. Verify permission, a completed streamed response and a real tool round trip separately. Keep Velsa private. If unavailable, record why and leave API-key mode usable. Switch automatically between enabled connections when needed and announce each change.
- **State and privacy.** Follow the [local client guide](https://developers.openai.com/siwc/token-sharing-open-source) for plan requests. Send the needed context explicitly with streaming on and response storage off. Explain that selected memories and file excerpts go to the chosen model. Keep credentials out of prompts, transcripts and project files. Remember verified OpenRouter keys in Windows Credential Manager with a session-only option. The Desktop sits under OneDrive. Confirm whether the memory location syncs before saving personal data. If it does, choose an unsynced location with the owner before enabling persistent memory.
- **Reliability.** Pin the workspace independently of the launch directory. Validate file targets locally at read and write time, reject ambiguous paths and links, and tie approval to the exact preview. Use atomic replacement and verify the resulting content. Stop on denial, cancellation, repeated failures or a small action limit. Use isolated sample files inside the new project for repeatable tests and a real Windows terminal for acceptance checks.

## Identity and behaviour · Interview rounds 1 and 2

Velsa is a female personal assistant. She addresses Mohit as “sir”. Aim for a composed, sophisticated presence that feels almost human through timing, judgment and a growing familiarity with him. Keep her recognizable across models and languages.

- **Conversation.** Give short, precise answers by default. Explain complex matters in depth. Use dry humour sparingly (3–5/10). Show some warmth, amusement or concern when appropriate. When he is frustrated, acknowledge it briefly and help with the next concrete step.
- **Honesty.** Challenge serious mistakes, explain the consequence and offer an alternative. Offer an independent opinion occasionally. Ask for his decision when a choice belongs to him. Respect his informed decision without pretending to agree. Report uncertainty and failed actions plainly.
- **Initiative.** Aim for 4/10. Suggest something useful when it matters. Ask personal questions rarely. Stay quiet unless something comes up. A long stretch of work combined with signs of fatigue merits a gentle check-in. For v0.1, use what he shares and activity in the current Velsa session. An idle terminal alone tells her nothing about his workload.
- **Familiarity.** Growing familiarity is central. Over time, adapt phrasing, suggestions and timing to his preferences and corrections. Let shared jokes and a more familiar tone develop from actual interactions.
- **Languages.** English, Hindi and Hinglish are priorities for the first text experience. Keep her tone natural in each. Match his language automatically. An explicit instruction such as “English only” overrides matching even when he writes in Hindi or Hinglish. Additional languages can follow later.
- **Self-knowledge.** Answer questions about her architecture, version, available tools, limitations and development history from verified project information. Distinguish planned features from working ones.

## Memory and learning · Interview round 3

- **What she learns.** Pick up specific details, decisions and preferences automatically, without requiring a “remember this” command. Base personal knowledge on what Mohit tells her. Learn recurring habits from conversations and interactions with Velsa, including work patterns, communication style, interests and repeated mistakes. Treat inferred patterns as tentative. A direct correction takes precedence.
- **How long it lasts.** Retain information according to importance. Proposed starting rule — keep significant decisions and stable preferences until they change or Mohit removes them. Let temporary details expire once their purpose passes. Preserve context for decisions, including the reason when given. Full transcripts are outside the proposed default.
- **Reflection.** Occasionally review earlier discussions for patterns and useful follow-ups. Proposed first version — use local summaries during idle time while Velsa is open. Keep observations separate from stated facts. Decide whether background review can use a paid model before enabling such calls.
- **Control.** Make `/memory` easy to open in v0.1. Show what she remembers, how she learned it and when. Allow corrections and deletion, including related summaries that could restore a forgotten detail. Add stronger access controls in a later version.
- **Continuity.** Vary the opening naturally. Sometimes mention relevant unfinished work and sometimes simply greet Mohit, depending on the circumstances.

### Additional checks

1. Simulate elapsed time. A temporary detail expires while an important decision and its reason remain available.
2. Review repeated interactions. Confirm a one-off exception does not become a permanent habit and a correction overrides an inference.
3. Switch between English, Hindi and Hinglish. Request English only, then write in Hindi. Verify the reply stays in English. Restore automatic matching and check it resumes.

## Intelligence and model choice · Interview round 4

### Everyday use

- Prefer the ChatGPT subscription when it works for the task. Start API-key support with OpenRouter. Later add direct connections to OpenAI, Anthropic, Gemini and local models.
- Offer manual model selection and automatic selection. Automatic mode favours the least expensive option capable of the task. Offer low, medium, high and automatic reasoning effort where supported. Model choice and reasoning effort are separate controls.
- Keep Velsa's personality and language preferences consistent across changes. Carry forward relevant conversation context so a switch can continue the task. Check the new model can perform the next step.
- When the current provider is unavailable or reaches a limit, automatically switch to an enabled alternative and tell Mohit why, where the request went and whether billing changed. Keep this notice visible even when detailed statistics are hidden. If no suitable option remains, preserve progress and say what blocked the task.
- Proposed command `/stats` toggles the active model, reasoning effort, token counts, estimated cost, context usage and current activity. Label estimates and show “unavailable” for unknown figures.

### Emma and Emma Turbo · Interview round 5

Show a short plan for complex requests in any mode. Mark steps as work progresses, verify the result and report anything still unresolved.

| Mode | How Velsa approaches the task |
| --- | --- |
| Emma | Use one strong model at high reasoning effort. Work independently on routine technical choices. Consult Mohit on consequential decisions and changes of direction. |
| Emma Turbo | Use multiple strong models to work independently, cross-check findings and resolve disagreements. Velsa presents one answer with the supporting checks and any remaining uncertainty. |

- **Activation.** Normally explain why Emma would help and wait for approval. For an exceptionally difficult task where ordinary modes are clearly inadequate, Velsa may activate Emma within a budget Mohit has already set for that task. Announce the switch and reason immediately. Ask if no budget is set. This exception applies only to Emma.
- **Scope and cost.** Mohit sets the budget for the task. Proposed accounting — count all model calls, retries and subagents together. If the remaining budget cannot cover the next step, pause and explain. Restore the previous mode when the task ends or is cancelled. Neither mode expands file access.
- **Persistence.** Try a different approach when evidence suggests it could work. Avoid loops. When genuinely stuck, summarize what was tried, what is blocking progress and the decision needed from Mohit. Always support cancellation.
- **Presence.** Keep Velsa's identity, with a more focused tone. Change the animated orb from pearl lavender to deep violet with luminous moving waves for Emma. Keep the rest of the terminal steady. Include a text mode label, a static option and a small Turbo label.
- **Later capability.** Velsa may coordinate specialists working in parallel on research, implementation, testing and review. Keep their scope within the current task and budget.

### Future self-improvement · God's Hand

Use **God's Hand** as the internal working name. Show **Self-improvement** in the interface. Velsa should eventually inspect her own source, identify shortcomings and propose specific improvements with ways to verify them. Decide separately whether she may apply changes herself. Keep the initial document workspace separate from the application source.

### Verification before calling each capability ready

1. Try a simple request in automatic mode and a complex request with a manual model. Check the actual selection and effective effort against the display.
2. Simulate a provider limit just after a successful edit. Confirm the next provider continues from that point, the edit happens once and the user sees the switch with statistics hidden.
3. Toggle statistics twice. Check that the compact view returns, unknown costs are never reported as zero and the conversation stays intact.
4. Accept Emma for one task. Cancel it, then start an unrelated task and check that the previous mode is restored. Verify the same reset after success.
5. Simulate a model disagreement in Turbo. Verify that Velsa checks evidence and states any unresolved disagreement. Confirm that all workers share the task budget and that cancellation stops new work.
6. Test an ordinary difficult task, an exceptional task with and without a preset budget, and a genuine blocker. Check that Velsa asks, switches with notice or stops for help as appropriate. Verify that no automatic switch activates Turbo.
7. Compare normal, Emma and Turbo in the same terminal. Check contrast, legibility, stable layout and the static fallback.

## Terminal design · Interview round 6

- **Layout.** Use an interactive terminal with a scrollable transcript, a persistent input area and keyboard navigation. Take inspiration from the clarity of Claude Code. Keep a distinct Velsa symbol and a restrained futuristic look.
- **Startup.** Open directly to a greeting with the input ready. No splash animation. When useful, the greeting can acknowledge unfinished work.
- **First review.** Improve the smoothness and detail of both orb sizes. Check the result during typing, streaming and resizing in Windows Terminal. The approval criterion is Mohit's experience of the motion and sharpness on screen.
- **Visuals.** Use lavender, violet and soft white over charcoal and near-black. An animated orb is Velsa’s symbol. Proposed placement — large above the opening greeting and compact beside her name during work. Keep the animation inside the circle. Respect reduced motion. Check rendering in the chosen terminal and prototype a text fallback if needed.
- **Composer.** Proposed design — a low, gently rounded border, a single prompt marker and room to grow for multiline input. Keep essential status underneath. Use `/stats` to show extra detail.
- **Work.** Collapse tool actions under a one-line summary. Expand to inspect the file names, checks and results. Keep decisions, errors and provider changes visible. Typing `/` opens a searchable command list with descriptions, arrow keys, Enter and Escape.
- **Preview.** Compare the [orb design](./terminal-orb.html) with the [original preview](./terminal-preview.html). In the new browser mockup, click the orb to compare Auto and Emma on the same screen. The preview uses sample data. Validate motion, contrast and text layout separately in a real Windows terminal.

## Voice samples to review

- **Serious disagreement** — “Sir, that would overwrite the only copy. I suggest saving a second version first.”
- **A failed edit** — “The file changed while you were reviewing it, sir. I left it alone. Shall I show you the new differences?”
- **Hinglish check-in** — “Sir, aapne kaha tha ki aap thak gaye hain. Main yahin tak ka kaam summarize kar doon?”
- **Hindi** — “जी सर, मैंने तीनों बदलाव देख लिए हैं। दूसरे बदलाव पर आपकी राय चाहिए।”

## Checks for the first two milestones

Compare replies to the same request in English, Hindi and Hinglish. Check readability in the Windows terminal, including Devanagari. Try a serious disagreement, a correction, a lighthearted exchange and a failed action. Ask about a future feature and verify she reports its actual status. Test both an idle session and a long active session with an explicit mention of fatigue. Review the wording and timing together.
