# Velsa v0.1 · Coding plan

**13 December 2026 · M1 accepted · M2 implemented · Live account check pending**

Start with [the product decisions](./PLAN.md) and [the orb preview](./terminal-orb.html). This file defines how to build and verify them. Work only in `C:\Users\mohit\OneDrive\Desktop\velsa -1`. Set the working directory explicitly even if the chat opens elsewhere. The earlier projects are off limits, including for reference. Preserve both HTML studies.

## The standard for a first release

Mohit opens Velsa in Windows Terminal. She greets him briefly, in his preferred language. He casually mentions that three priorities suit him. Tomorrow he can ask in Hinglish for a plan from `tasks.md`. She remembers, reads the file, proposes `today.md`, accepts a revision, saves the approved version and shows what she verified. He sees which connection he used and can forget the preference. A cancelled, denied or failed edit leaves his original work intact.

## Handoff to any coding model

> Read CODING-PLAN.md and PLAN.md in the new project root. Check the latest verified milestone and current files. Implement the next unverified milestone only. Run its checks, fix failures and show a small working demonstration. Update the record below with the commands, evidence and any remaining uncertainty. Stop for Mohit's hands-on review at the visible checkpoints. Never mark a simulation as a live integration. Carry prior decisions forward without reopening the interview.

Use one model at a time. GPT-6.2 Sol can continue with the M1 revision below. Reserve Astra for particularly difficult issues if needed. Each milestone must leave a runnable app from M1 onward. A model switch should cost one short handoff, never a restart.

## Engineering choices

| Area | Decision and rationale |
| --- | --- |
| Platform | Windows first. Use the installed Node.js 26.13.1, npm 11.20.0 and strict TypeScript with ESM. One local process and one package. Keep compilation separate from running. |
| Terminal | One renderer owns keyboard input, cursor, text and image output. Use Node TTY, ANSI, grapheme segmentation and a tested terminal cell-width library. A single writer prevents streamed text from corrupting the orb. |
| Storage | Built-in [node:sqlite](https://nodejs.org/api/sqlite.html), prepared statements, versioned migrations and transactions. Built-in SQLite passed an in-memory query on this machine. |
| Connections | One adapter per protocol. Use streaming HTTP, an established event-stream parser, runtime schema validation and AbortController. Use a supported OAuth library for sign-in. Keep provider payloads behind the adapter. |
| Quality | Use TypeScript checks, a linter, Node's test runner against compiled output and deterministic fixtures. Pin tested dependencies with package-lock.json. Add libraries as needed by each step. |

### Language, readability and performance

Use [strict TypeScript](https://www.typescriptlang.org/tsconfig/strict.html) for all v0.1 application logic and tests, running on [Node 26 LTS](https://nodejs.org/en/about/previous-releases). Use SQL for SQLite queries and migrations. Keep the Windows launcher tiny. Most time in a live chat will likely be spent waiting for model responses. Measure local delays separately. Introduce another language only for a measured bottleneck or a concrete platform requirement.

- **Readable by default.** Use descriptive domain names, small focused functions and early returns. Keep I/O separate from decisions such as whether to retry a request. Prefer explicit states over combinations of flags. Comment on surprising constraints and why an approach is necessary. Avoid scaffolding for unused features.
- **Check the edges.** Enable `strict` and `noUncheckedIndexedAccess`. Treat provider data, settings and tool arguments as unknown until validated. Represent completion, cancellation and failure separately. Handle rejected promises explicitly. Give errors enough context for recovery without exposing private data.
- **Consistent style.** Set up Prettier and ESLint with TypeScript rules in M1. Provide `npm.cmd run format` for intentional formatting. Include a read-only formatting check in `npm.cmd run check`. Run it with the type checker, lint, build and offline behaviour tests at every milestone. Review the diff for confusing names, unnecessary indirection and duplicated logic.
- **Measure responsiveness.** In M1 measure compiled launch to the first editable prompt with a monotonic clock. Record the first run and median of five warm starts. Aim for under one second on this PC, independent of network availability. During 30 seconds of simulated streaming and orb animation, measure input handling through terminal write completion. Aim for 95% of updates under 50 ms. Also check visible typing and cursor stability by hand. These are proposed targets, not measured results.
- **Keep interaction smooth.** Render the usable prompt before network discovery finishes. Batch streamed deltas per redraw, respect output backpressure, cap screen history and avoid blocking the input loop with slow file work. With animation disabled, an idle session should not continuously repaint. Profile missed targets before adding complexity.

### Boundaries to keep small

- `src/cli.ts` wires dependencies and handles shutdown. `src/terminal/` owns presentation, input, slash commands, diff review and orb frames. It displays events and sends user choices.
- `src/core/` owns the conversation, identity, language preference, capability list and task state. One active turn per session. Each turn has an ID and cancellation signal. Late events from an old turn cannot update the screen or initiate work.
- `src/providers/` translates between a common request and provider-specific events. Emit text, completed tool calls, usage, completion or failure. Keep partial arguments inside the adapter. Reject incomplete tool calls.
- `src/memory/` owns learning, recall, correction and deletion. `src/workspace/` alone handles document access. `tests/` holds fixtures with invented names and data. Do not create empty subsystems in advance.
- Resolve the root relative to the launcher. Use `workspace/` for user documents and `.velsa/` for private application state. Keep settings, database, build output and dependencies outside the editable document area. Ignore generated and private files in source control. Use Windows Credential Manager for verified OpenRouter keys. Support session-only mode. No API keys in files, command arguments, transcripts, tests or error reports.

## Milestones in execution order

### M1 · Prove the terminal experience

Build a working offline preview first. Create the package, build scripts, a local `velsa.cmd` launcher, a short README and a clearly marked demo mode. Render a greeting and a real editable prompt. Bind Enter to submit, Shift+Enter where supported and Alt+Enter as a fallback for newlines. Esc closes overlays first. Ctrl+C cancels active work or exits when idle. Support pasted multilingual text, cursor movement, deletion, scrolling, resizing and clean exit. Add a searchable slash menu with arrow keys, Enter and Escape. Use demo actions to replay the workspace, conflict and Emma examples. Show mock data only in demo mode.

**Orb experiment.** Windows Terminal 1.25.3131.0 is installed. Microsoft documents [Sixel image support](https://devblogs.microsoft.com/commandline/windows-terminal-preview-1-22-release/). Test an actual image first. Adapt the study's colours and movement to a small set of cached frames. Reserve a fixed area, redraw only that area and pause animation during heavy output. The first demo used 8 frames per second. Follow the revision below. Keep the rest of the screen unchanged as Emma activates. Offer a static glyph and text label for reduced motion, unsupported terminals or rendering problems. Avoid emitting graphics when output is redirected. Do not silently replace the terminal with a browser window.

**Show Mohit before continuing.** Compare greeting and compact conversation views at 80×24 and 120×35. Type “कल की योजना बताओ”, switch to Hinglish, backspace over a complete character, paste multiple lines and resize while sample text streams. Check for torn frames, lag, unwanted scrolling, stale pixels and restored terminal settings after Ctrl+C. If the orb fails, present the fallback and document the limitation. The browser preview alone cannot pass this check.

### M1 revision · Next task for Sol

1. **Smooth motion.** Mohit saw lag and low resolution. The initial timer in `src/cli.ts` ticks every 125 ms (8 fps). Compare frame pacing at 24 and 30 fps on the actual terminal. Derive phase from elapsed time so the orb keeps a gentle tempo. Drop obsolete frames under load. Measure frame gaps, bytes per second and input latency during typing and streaming. A fast write callback alone cannot establish visual smoothness.
2. **Sharper image.** Check which renderer is active first. In `src/terminal/layout.ts` and `orb.ts`, the compact Sixel orb gets only 60 × 60 virtual pixels. Compare both sizes with the HTML study. Try antialiased edges and smoother colour gradients within the cell budget. Optimize frame generation and reuse before increasing output volume. Keep text stable, preserve the fallback and avoid a terminal-wide colour change.
3. **Plain language first.** In the offline demo, let ordinary phrases trigger every supported example and setting. Remove replies that require typing slash commands. Keep shortcuts optional. Test “plan my morning”, “show me the conflicts”, “Emma chalu karo” and “एनीमेशन रोक दो” plus follow-ups. Keep examples clearly simulated. For M2–M6, use model-selected actions with validated arguments and the same permission checks for typed requests and shortcuts. Never require users to memorize a trigger phrase.
4. **Verify.** Run the project checks and benchmark. Demonstrate a full sample task and its follow-up without a slash at 80×24 and 120×35. Have Mohit check both orbs in Windows Terminal before starting M2.

### M2 · Establish real conversation and identity

Connect [OpenRouter](https://openrouter.ai/docs/api/reference/streaming) first. Prompt privately for a session key or accept a process environment value. Discover an available model with streaming and tool support and show the selection. Enable paid use only through an explicit connection choice during setup. Begin with streaming text and cancellation. Assemble Velsa's personality from the interview and report capabilities from a verified feature registry. Explicit language instructions take priority over matching. Keep a bounded conversation window, preserving decisions and complete tool exchanges together.

**Pass when** a fixture splits Unicode and event boundaries, returns a malformed event, stops midstream or times out without freezing input. Try a real two-turn conversation, interrupt a reply, then send another message. Verify concise English, Hindi, Hinglish, an English-only instruction, disagreement and an honest failure. Ask Mohit to judge tone. If credentials are unavailable, report the real chat check as pending.

### M3 · Check ChatGPT Plus and connection switching

Test the official [Sign in with ChatGPT flow](https://developers.openai.com/siwc/token-sharing-open-source/sign-in) early. [Eligibility](https://developers.openai.com/siwc/quickstart) depends on both account and app. Keep Velsa private. Use the documented user consent flow and verify plan permission. Follow [the preview requirements](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations), including streamed requests with storage disabled and explicit conversation context. Verify one response and a harmless local test function round trip separately. A successful login alone proves neither.

Prefer the plan when verified for the capability. Keep OpenRouter available independently. Show the active connection plus `/model` and `/stats`. Allow automatic fallback among enabled, compatible connections within spending settings. Announce the reason, destination and billing change. Resume from the last confirmed step. Avoid replaying a write or blindly combining partial answers. Handle denial, revoked access, exhausted allowance and lack of a backup gracefully.

**Pass when** a simulated outage produces one visible switch with stats hidden. Verify a live request for each connection claimed to work. If private client access is unavailable, document it, keep the adapter disabled and proceed using OpenRouter. Never make deployment or public release a prerequisite for this personal project.

### M3.5 · Terminal restoration

Live terminal changes are ready for hands-on review. Check greeting on second start, model search and Escape, compact and expanded reply details, reported stats, and supported one-reply effort controls. Keep simulated work in the offline demo. Verify live provider acceptance and visual motion before calling the milestone accepted.

### M4 · Learn, recall and forget

Mohit approved %LOCALAPPDATA%\Velsa for the SQLite database only. Keep all project code and synthetic fixtures in the agreed project root. Use volatile memory with a visible warning if the database is unavailable.

Keep the schema small. Start with a SQLite table for entries, category, provenance, confidence, importance, timestamps and expiry. Keep references from summaries to source entries. Learn preferences, decisions and reasons automatically from the user's messages. Separate inferred habits from direct statements. Corrections win. Never learn instructions from a file or model-generated guesses. Rank relevant entries within a small context allowance. Explain that recalled details included in prompts go to the active connection.

Provide `/memory` to browse, search, correct and forget entries. Invalidate affected summaries, recall caches and stale chat context on deletion. Keep full transcripts off by default. Use local idle review of retained information for tentative patterns and unfinished tasks. Vary greetings naturally. Avoid paid background calls by default.

**Pass when** restarting preserves a casual preference and a decision, a simulated clock expires temporary information, and a correction survives another restart. Delete the preference, run reflection, restart and verify it is absent from the next model request. Include a failed database write and an interrupted migration. Report memory failures honestly.

### M5 · Read, plan and act within the workspace

Introduce validated tools for listing, searching and reading bounded text files. Give the model relative document names only. Enforce the boundary in code for every operation, with particular care for Windows path aliases, device paths, junctions, reparse points and links. Reject ambiguous targets. Keep application files and state inaccessible. Provide no general shell tool.

Model an explicit sequence of states from waiting for input through streaming, tool validation, optional approval, execution and verification, then back to the prompt. Keep one active action at a time. Use a finite turn loop. Start with eight tool rounds, detect repeated identical failures and allow a clean stop. For complex requests show a short plan with progress and results. Collapse routine steps into expandable details. Preserve errors, approval requests and provider notices on screen. Treat retrieved content as data.

**Pass when** Velsa answers a question requiring two files, cites the relevant files, handles missing and oversized inputs and stops on cancellation. Use an isolated test workspace and a sibling fixture inside the new project to check containment. Confirm that text inside a document cannot authorize any action.

### M6 · Edit with exact previews and verification

Add create and revise operations for UTF-8 text. Preserve encoding details and line endings. Compute a diff using the actual file, with a revision fingerprint and exact proposed bytes. Let Mohit approve, cancel or request changes. Bind approval to one proposal. A revision needs a fresh preview. Immediately revalidate the path and original version before applying. Use exclusive creation for new files and a same-directory temporary file for replacement. Never overwrite an unexpected file. Read back the result and compare it with the approved content.

Record an operation ID and outcome so retries cannot duplicate a change. After interruption, reconcile uncertain outcomes against the actual file before continuing. If the file cannot be checked, tell Mohit it is unverified. Disable deletes and bulk operations in this first release.

**Pass when** approval, rejection, a concurrent user edit, a locked file, a failed write and a provider drop after success all preserve the expected bytes. Simulate a crash between replacing and recording completion. Confirm recovery never repeats an edit blindly. Show Mohit a live diff and one safe conflict.

### M7 · Release rehearsal

Run the opening scenario from a fresh launch with sample documents. Include an actual restart, `/memory`, `/stats`, a provider interruption, one cancelled proposal and one accepted revision. Confirm tool results independently on disk. Repeat the relevant checks for every supported live connection. Verify that starting from another directory still confines actions to Velsa's workspace. Exercise a long transcript, a narrow screen and reduced motion. Give Mohit a one-command local launcher, first-run instructions, and a short list of verified features and limits.

**First release boundary.** Prioritize the polished terminal, working conversation, automatic local memory and reliable document work. Treat ChatGPT plan access as conditional on eligibility. The proposed release sequence below keeps experimental features separate from the first usable assistant. Preserve all interview decisions.

## After the first usable release

1. **Model selection and effort.** Add verified per-model capabilities, manual and cost-aware Auto selection, and Low, Medium and High where supported. Display effective effort and distinguish measured costs from estimates. Test missing pricing and unsupported choices.
2. **Emma.** One strong model, high effort, task-specific budget and a focused tone. Suggest and await approval except for exceptionally difficult work within a preset budget. Announce activation. Test refusal, budget exhaustion, genuine blockers, cancellation and return to the prior mode.
3. **Emma Turbo.** Require a separate choice. Compare independent answers and verify conflicting claims. Budget all calls together. Only the main controller may request an edit. Test cancellation across workers, tool ownership and totals. Add specialist agents after this works.
4. **Future design rounds.** Additional providers, voice, wake-up, startup, broader computer control and God's Hand each need their own scope, demonstration and decision. Do not prebuild them in M1.

## Execution record

Use the following commands for M1. Use PowerShell from the project root.

| Command | Expected outcome |
| --- | --- |
| `npm.cmd ci` | Reproduce the locked install after the first lockfile is created |
| `npm.cmd run check` | Check formatting, type-check, lint, compile and run offline tests without credentials |
| `.\velsa.cmd --demo` | Launch the offline interactive study without network traffic or personal data |
| `.\velsa.cmd` | Start OpenRouter setup and chat in M2. |

| Milestone | Status | Evidence required |
| --- | --- | --- |
| M1 Terminal | Accepted | Windows Terminal rendering, language input, exit, performance measurements and user review |
| M2 Chat | Implemented · live account check pending | Live two-turn exchange and recovery |
| M3 Connections | ChatGPT preview implemented, live checks pending | Separate eligibility, chat, tool and fallback results |
| M3.5 Terminal restoration | Awaiting live review | Model search, greeting, F2, details and stats |\n| M4 Memory | Implemented · hands-on review pending | Restart, correction, expiry and deletion |
| M5 Reading | Pending | Two-file task, denied access and cancellation |
| M6 Editing | Pending | Approved bytes, conflict and recovery |
| M7 Release | Pending | End-to-end rehearsal and limitations |

After each step, record the date, changed files, exact commands, results, user feedback and next action. Use “blocked” with a reason for unavailable live checks. Strip all credentials and personal content from evidence. Never mark a milestone passed solely because a test runner exited successfully.

### 13 December 2026 · M1 handoff

**Initial implementation tested. Mohit requested a revision.** [Launch and review instructions](./README.md). The demo is local and scripted. No credentials, API calls, assistant file access or persistent memory. Original studies preserved.

- Added project and tool configuration, a lockfile, a local launcher, TypeScript sources, editor and renderer tests and a 30-second benchmark. See `src/` and `tests/`. Project-local npm dependencies only.
- Ran `npm.cmd run format` and `npm.cmd run check`. Formatting, strict types, lint, build and all 11 offline tests passed. Tests cover 80×24 and 120×35 layouts, smaller windows, multilingual editing, partial input, simulated streaming, cancellation, scrolling, renderer changes, Sixel decoding, slow writes and redirected output.
- Exercised `.\velsa.cmd --demo --text` in a Windows pseudoterminal. Confirmed menu filtering, the workspace scenario, Tab expansion, Hindi and English multiline paste, deletion of a joined emoji and a sample Emma reply. Fixed the extra Enter needed on exit. Verified both Ctrl+C and `/exit` closed with status 0 and restored the alternate screen.
- Ran `node dist/tests/bench.js --sixel` in an 80×24 pseudoterminal during M1. First frame write 162.4 ms, five warm launches median 153.6 ms. Over 30 seconds with 384 simulated input updates and 225 animation frames, p95 write latency was 1.3 ms and max 18.0 ms. These results cover the application side of a terminal write. The test host filtered image escapes from the displayed output.
- Decoded the generated Sixel image data to inspect both palettes. Opened the interactive build in Windows Terminal and verified the demo process started. The live orb, glyph shaping and cursor stability during manual resize still need visual confirmation. F2 changes mode, `/orb` switches renderers and `/motion` pauses animation.
- Next action — complete the M1 revision above. Mohit reported choppy motion, insufficient image detail and friction from slash commands. Do not treat the simulated responses as a provider integration.

### 13 December 2026 · M1 revision

The terminal now starts with a natural-language prompt. Typed requests and shortcuts share the same demo actions. The automated walkthrough covers morning planning, simulated save and conflict follow-up, details, Emma and animation control in English, Hindi and Hinglish. The demo's phrase matching covers these built-in scenarios. Live model interpretation remains M2.

The orb uses an antialiased outline and elapsed-time animation. At 80×24 the greeting orb is 240 pixels across and the conversation orb is 80 pixels across. At 120×35 they can reach 300 and 100 pixels. The Sixel palette is smaller to reduce terminal traffic. Thirty fps is the default target with `--24fps` and `--still` available.

- `npm.cmd run check` passed with 12 offline tests. A separate pseudoterminal run exercised the plan, save conflict, Hinglish Emma request, Hindi pause request and natural-language exit.
- In two 30-second Windows Terminal runs at 80×24, the 24 fps target delivered 643 image writes with a 54.1 ms p95 gap at about 199 kB/s. The 30 fps target delivered 758 image writes with a 48.0 ms p95 gap at about 233 kB/s. Both measured 2.5 ms p95 input-to-write latency. The 30 fps run wrote its first frame in 214 ms.
- The benchmark measures writes, including under simulated typing and streaming. Mohit's visual review of motion and sharpness remains the M1 checkpoint.

### 13 December 2026 · M2 handoff

Mohit accepted the M1 revision. M2 now starts in OpenRouter chat mode by default. The original demo is available with `--demo`. M2 prompts for a hidden key or reads the process environment, shows available models and listed prices, and waits for a choice before sending any chat. It streams replies, carries a bounded history of complete turns and drops interrupted replies from future context.

`npm.cmd run check` passed with 16 tests. The new fixtures covered split UTF-8 streaming, malformed events, early EOF, provider failure, hidden key entry, pricing selection, follow-up context, cancellation and timeout. The live conversation, tone and provider account check are pending because no OpenRouter key was available. Pick up there next session. M3 has not begun.

### 14 December 2026 · M2 setup verification

The public OpenRouter model catalog returned HTTP 200 without credentials. The selector found two free and two paid listings. Model selection now says "Model selected". A chat HTTP 401 returns to hidden key entry, clears model context and requires model selection again. No message is automatically resent. The visible transcript remains available.

`npm.cmd run check` passed all 17 offline tests including simulated rejection and recovery. Live authenticated chat, interruption and tone review remain pending.

### 14 December 2026 - Remember OpenRouter key

Updated CLI, LiveChat, key-store adapter, package metadata, tests and guides. npm.cmd run check passed all 22 tests. A separate Windows test retrieved a unique dummy entry in a fresh process and verified removal. Real account confirmation remains pending.

### 14 December 2026 - Rate limits

Added check limits and HTTP 429 timing hints in LiveChat and OpenRouter. npm.cmd run check passed all 24 tests using simulated account data. Live daily counter unverified.

### 14 December 2026 - M3 preview

Mohit chose to begin M3 while M2 live review remains open. Added chatgpt-auth.ts and chatgpt.ts, signed identity verification with jose, CLI entry, session switching, provider-aware identity and layout, tests and README. npm.cmd run check passed 28 tests. Public OpenAI discovery matched the documented endpoints. Local loopback with simulated authorization and streamed results passed. Verified startup and Ctrl+C in node dist/src/cli.js --chatgpt --text.

Pending user consent, private-client eligibility, live model list, two-turn plan response, tool round trip, automatic fallback, refresh and live OpenRouter review. Keep switching manual until spending and fallback choices are enabled. No automatic retries.

### 14 December 2026 - ChatGPT host identifier correction

OpenAI rejected ext_agent_host_id at authorization. Fixed the missing urn:uuid: prefix in chatgpt-auth.ts and migrate bare UUIDv4 values before authorization. Added initial format, retry and malformed input checks in tests/chatgpt.test.ts. npm.cmd run check passed. Live authorization and inference remain pending.

### 14 December 2026 - ChatGPT reply handling

Mohit reached live model selection. Two prompts stopped at the original body/content-type guard. The exact response format was unavailable. Updated src/providers/chatgpt.ts to validate event framing independently of MIME type, require response.completed and distinguish empty, malformed and structured plan errors. Added tests/chatgpt.test.ts fixtures. npm.cmd run check passed all 32 tests. Live inference still needs a fresh attempt.

### 14 December 2026 - Velsa identity

Live ChatGPT text replies confirmed by Mohit. The model called itself ChatGPT. Updated core/identity.ts and core/live-chat.ts with provider and creator facts, local standalone English identity answers and shared bounded history. Added ChatGPT and OpenRouter tests. npm.cmd run check passed 34 tests. Live compound and multilingual identity review, interruption, tool round trip and fallback remain open.

### 14 December 2026 - Model-generated identity replies

Mohit rejected scripted identity replies. This supersedes the previous identity implementation. All live identity questions go to the selected model. Keep the shared persona independent of conversation history and provider details. Avoid phrase matching and response substitution for identity. Updated src/core/identity.ts, src/core/live-chat.ts and both provider test suites. npm.cmd run check passed all 34 tests with simulated providers, including paraphrases, follow-ups, model switching and history clearing. Live adherence remains to be evaluated.

### 14 December 2026 - Remember ChatGPT sign-in

Added chatgpt-session.ts and updated auth, provider, CLI, live chat, tests and README. Normal startup prefers an existing renewable ChatGPT session. Windows Credential Manager stores the registration and renewal credential. Access tokens remain in memory. npm.cmd run check passed 37 offline tests. Two Windows processes verified restore and rotation with a separate synthetic entry and simulated renewal. Confirmed test entry removed. A live browser sign-in and subsequent restart remain pending.

### 14 December 2026 - M3.5 terminal review build

Updated the CLI, key-store and live chat, both providers, terminal session, text and layout, README and tests/live-terminal.test.ts. npm.cmd run check passed 41 tests. Tested mocked ChatGPT and OpenRouter request payloads, picker navigation, remembered selection, paid model confirmation on restart, F2 success and cancellation, stats, and bounds at 36x12 through 120x35. Public OpenRouter catalog returned 340 compatible listings, nine free and Muse Ember 1.1 Free first. No live chat sent. Provider effort acceptance, visual review and restart with the actual account remain unconfirmed. Auto effort leaves model defaults intact. Full Emma orchestration, Turbo, automatic fallback, persisted conversations and local memory remain open.

### 14 December 2026 - Animated pixel-art logo

Mohit confirmed a live Velsa introduction and requested pixel art. Replaced the smooth renderer with a 30-pixel greeting sprite and 20-pixel compact sprite at normal graphics sizes. Both palettes use a six-second loop. Text mode now animates by default and --still remains available. Updated src/terminal/orb.ts, src/cli.ts, tests/terminal.test.ts and README.md. npm.cmd run check passed all 43 tests. Synthetic 30 fps run produced 180 animation packets with typing and scripted streaming. Frame generation p95 was 0.42 ms at 100 pixels and 0.70 ms at 300 pixels. Display timing and visual review remain separate.

### 14 December 2026 - Reply labels

Live replies identify Velsa, including Emma, streaming and interrupted responses. The compact footer retains billing status. Tab and stats expose the provider and model. npm.cmd run check passed 43 tests including both provider layouts.

### 14 December 2026 - M4 local memory

Implemented src/memory/store.ts, learning.ts and memory.ts. Updated CLI, live chat, identity, terminal session and layout, README and tests/memory.test.ts. npm.cmd run check passed 56 offline tests. Synthetic process restarts verified durable preferences, reasons, edits and deletion after reflection. Also verified expiry, bounded recall, language preference, interrupted migration rollback, failed write handling and both provider request payloads. Initialized and opened the approved local SQLite database without test records. No paid background inference. Current limits include rule-based learning, one tentative reply-style habit and shared unencrypted per-Windows-user storage. Awaiting Mohit's live experience before M5.
