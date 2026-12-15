# Velsa v0.1 · Coding plan

**15 December 2026 · Velsa 0.1.0 · M7 local release verified · live account checks pending**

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

### M4.5 · Hybrid memory and conversation continuity

Added explicit, confirmation-based AI extraction, local concept matching, topic-based consolidation, an optional encrypted SQLite snapshot and a single provider-specific resume point. Keep ordinary chat to one request. Require explicit action before enabling encryption or persisting recent messages. See README for commands and limitations.

### M5 · Read, plan and act within the workspace

Introduce validated tools for listing, searching and reading bounded text files. Give the model relative document names only. Enforce the boundary in code for every operation, with particular care for Windows path aliases, device paths, junctions, reparse points and links. Reject ambiguous targets. Keep application files and state inaccessible. Provide no general shell tool.

Model an explicit sequence of states from waiting for input through streaming, tool validation, optional approval, execution and verification, then back to the prompt. Keep one active action at a time. Use a finite turn loop. Start with eight tool rounds, detect repeated identical failures and allow a clean stop. For complex requests show a short plan with progress and results. Collapse routine steps into expandable details. Preserve errors, approval requests and provider notices on screen. Treat retrieved content as data.

**Pass when** Velsa answers a question requiring two files, cites the relevant files, handles missing and oversized inputs and stops on cancellation. Use an isolated test workspace and a sibling fixture inside the new project to check containment. Confirm that text inside a document cannot authorize any action.

### M5.5 · Read-only project review and recursive search

The user approved recursive workspace search and review of selected Velsa source and documentation. The reader checks each directory and keeps parent handles open. Project file access uses a separate fixed allowlist. Model-assisted architecture questions require explicit approval of numbered excerpts. No self-modification, dependency scanning or access to stored personal data.

Implemented in the Windows reader, workspace planner, terminal, live chat and identity. The offline suite passed 71 tests including nested paths, protected files, junctions, scope separation and approval routing through simulated ChatGPT and OpenRouter. Quality of live model recommendations remains unverified.

### M5.6 · Natural communication and voice readiness

Keep intent parsing on the user input path. Separate local, reversible controls from requests requiring explicit permission. Constrain model assistance to an isolated classification request with a fixed choice set and next-turn confirmation. Preserve the ordinary chat request count. Keep the original reply in bounded history and derive terminal and speech text without adding a speech service. Retain Quick, Emma, model selection, memory and read-only file access.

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
| M3.5 Terminal restoration | Awaiting live review | Model search, greeting, F2, details and stats |
| M4 Memory | Implemented · hands-on review pending | Restart, correction, expiry and deletion |
| M4.5 Hybrid memory | Implemented · live review pending | 62 offline tests passed with synthetic SQLite, mock key storage and simulated providers. Real Windows key storage and live model suggestions remain unverified. |
| M5 Reading | Implemented · live review pending | Two-file task, denied access and cancellation verified offline |
| M5.5 Source review | Implemented · live review pending | Local search, source filtering and approved excerpts |
| M5.6 Communication | Implemented · live review pending | 81 offline tests passed. Try conversational controls and judge live tone in all three languages. |
| M6 Editing | Implemented · offline checks passed | Reviewed a terminal diff and stale save in a disposable workspace. Checked interrupted writes, competing rename and recovery. |
| M7 Release | Windows local release · live accounts pending | Separate launches, synthetic memory, both provider fixtures, packaged CLI, interruption, cancellation, revision and exact bytes |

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

Implemented src/memory/store.ts, learning.ts and memory.ts. Updated CLI, live chat, identity, terminal session and layout, README and tests/memory.test.ts. npm.cmd run check passed 56 offline tests. Synthetic process restarts verified durable preferences, reasons, edits and deletion after reflection. Also verified expiry, bounded recall, language preference, interrupted migration rollback, failed write handling and both provider request payloads. Initialized and opened the approved local SQLite database without test records. No paid background inference. Current limits include rule-based learning, one tentative reply-style habit and shared unencrypted per-Windows-user storage. M4 hands-on review remains pending.

### 14 December 2026 - M5 read-only workspace

Implemented local planning and sequential reads in src/workspace/tools.ts, a Windows file reader in src/workspace/WorkspaceReader.cs and its build step in build-workspace.mjs. Updated live chat, identity, terminal controls, ignore rules, README, package build and tests/workspace.test.ts. Plans use explicit user filenames, with up to eight reads and immediate stop on failure. There is no automatic retry or model-directed file access. A single provider request requires approval of an in-memory snapshot. Local results stay on screen.

npm.cmd run check passed 68 tests. Synthetic Windows fixtures exercised search, Unicode, missing and oversized files, hard links, junctions, denial, cancellation and changed documents. Simulated ChatGPT and OpenRouter responses verified two-file request routing, source labels and isolation. Live model answer quality and hands-on terminal review remain pending. No user files were added. See README for limits.

### 14 December 2026 · M5.6 handoff

Added src/core/intents.ts, response.ts and speech.ts. Updated core/identity.ts and live-chat.ts, terminal/session.ts, the shared Turn type in src/demo.ts, workspace/tools.ts, README.md and PLAN.md. Added tests/communication.test.ts and extended tests/workspace.test.ts. No new dependencies or read permissions. The new modules remain outside the default source allowlist.

Ran **npm.cmd run check** from the project root. Formatting, strict types, ESLint, the TypeScript and Windows helper build, and all 81 offline tests passed with zero skips. The suite includes the previous 72 tests. Simulated ChatGPT and OpenRouter streams checked provider-independent instructions, fragmented replies, raw history, isolated model suggestions and explicit one-time sharing. Additional coverage includes typos, code and math preservation, Hindi and Hinglish, accidental activation, literal search follow-ups, compound approvals, keyboard controls, mouse scrolling and cancellation.

For a quick review in connected chat, try “emaa chalu karo”, “turn it off”, “shwo stats and pause animation”, then “search workspace” followed by a term. Inspect a local file and say “summarize it”. Cancel the approval with Esc. For a speech example, the input “₹1,500” yields “One thousand five hundred rupees.” No audio is generated.

Live account calls, tone, visual review and pronunciation by a future speech engine were outside this offline check. No M5.6 hands-on feedback recorded yet. M6 had not started at this checkpoint.

### 14 December 2026 · Early M6 handoff

Mohit requested early M6. Added src/workspace/edits.ts and WorkspaceEdits.cs, wired the helper through WorkspaceReader.cs, build-workspace.mjs and workspace/tools.ts, and updated the CLI, identity, intent routing, LiveChat, terminal session and layout. Added tests/edits.test.ts. README and PLAN describe the current boundary. No new dependencies. M7 was pending at this checkpoint.

Preview a named creation, whole-text update, single-line change or append. Saving the previous completed model answer uses the original text. The terminal accepts a separate approval only while a preview is pending. A replacement draft receives a new ID and hash. Unknown approval text cancels. No document, model output, automatic chain or provider retry can approve a write. Existing project file access stays read-only.

The Windows helper verifies open directories, snapshot bytes, file identity and last-write time. It stages and flushes a same-directory file, uses non-overwriting creation or File.Replace, then reopens and hashes the destination. The .velsa folder holds operation receipts and a cross-window lock. Startup compares pending receipts to disk without replay. An ordinary external edit invalidates the preview. The final Windows replacement is path-based, so concurrent external renames in the last interval between the check and swap are a remaining limitation. Keep concurrent editors and sync changes out of the save window.

Verification used **npm.cmd run build**, an isolated Windows helper walkthrough under dist and **npm.cmd run check**. The walkthrough created Note.md, changed line 2 and rejected a stale append after an external modification. The first check caught a clipped help heading. Condensing the help text restored it. The final check passed formatting, strict types, lint, build and all 88 offline tests, including seven new editing cases. Tested synthetic files only, an exclusive Windows lock, linked or swapped paths, BOM and mixed line endings, restart from simulated pending receipt state, duplicate submission, cancellation, revision and a simulated provider outage after saving.

Next checkpoint is interactive review of the diff and a safe conflict in Windows Terminal. Live provider behavior, OneDrive sync races and actual power-loss recovery have not been verified. No live account requests or real workspace document changes were used for this build.


### 14 December 2026 · Guided work in early M6

Added workspace/focus.ts, workspace/writing.ts and tests/guided.test.ts. Updated workspace tools and previews, LiveChat, shared identity, memory language selection and the README. File references come from validated results. The model may propose only the text of one file. Local code selects the destination, retains its pre-generation revision and verifies an explicitly approved save. Draft revisions require new approval. Isolated calls use the explicit language choice without chat history or personal facts. Local status queries require no inference.

Ran npm.cmd run build, node --test dist/tests/guided.test.js and npm.cmd run check. Formatting, strict compilation, lint, Windows helper build and all 91 offline tests passed with zero skips. Simulated both providers, refused an invented target, rejected stale content and checked that isolated drafts stay out of chat history. Real provider draft quality and hands-on terminal review remain open. Authorization and storage limits from early M6 still apply.

### 15 December 2026 · M6 verification

- Added bounded line diffs, highlighted additions and removals, mixed-ending preservation and exact phrase replacement. Local and model-assisted revisions respect the selected part. The model receives only the selected text for a narrow revision after sharing approval. Every revised proposal needs a new save decision.
- Creation now checks the parent directory identity. The Windows helper stages and validates inside a file transaction, locks the existing file through the rename and reads back the committed bytes. Saves stop if the required Windows transaction support is unavailable. Pending receipts are checked at startup and before a new commit to the same destination.
- Ran **npm.cmd run check**. Formatting, strict types, lint, build and all 95 offline tests passed with zero skips. The disposable Windows fault helper tested a failed staging write, a competing rename after validation, and process exit just after commit. Restart verified the saved append once. The production build excludes the fault implementation.
- Reviewed the 80×24 terminal output with a disposable Note.md. The preview changed chapter 1 to chapter 2. An external edit to chapter 3 invalidated approval and remained on disk. Both provider fixtures verified limited sharing and a separate save approval. See [the replay instructions](./README.md).
- No real documents, account calls or new dependencies. Live terminal appearance, provider quality, power loss and OneDrive sync behavior remain outside the offline check. M7 was pending at this checkpoint.

### 15 December 2026 · M7 · Velsa 0.1.0

Updated the CLI, launcher, package metadata, terminal, memory, workspace planner and chat routing. Added daily-plan.ts, diagnose.ts, release-stage.ts, release.test.ts, pack-release.ps1 and START-HERE.txt. Run `.\velsa.cmd --local` for immediate local use. A default launch tries configured connections before local mode.

- `npm.cmd run check` passed formatting, type checks, lint, Windows compilation and all 100 offline tests. After final greeting and language changes, reran the release scenario with `node --test dist/tests/release.test.js`. All five passed. Each connection used separate learning and planning processes, a synthetic SQLite database and a disposable Windows workspace with a decoy in the calling directory. The local restart accepted a casual preference and a Hinglish planning request. Both simulated transports handled a dropped response without replay. Verified the cancelled proposal, revised plan, exact file bytes and single receipt. Covered /memory, /stats, 36×12, 120×35, 74 turns, scrolling and reduced motion.
- Tested `.\velsa.cmd --local --session-only --still --text` in a Windows pseudo-terminal and checked /home and /exit. A synthetic 58-reply bilingual transcript took 48–66 ms per layout before caching and 0.1–0.6 ms after warming the cache. This excludes display time.
- `npm.cmd run release` packages locked production dependencies offline, extracts the ZIP, runs the installation check and prints its SHA-256 digest. Verified an extracted launcher from a separate directory, saved a two-priority plan after revision and compared disk contents and receipt count. Only disposable sample files were used.
- The unauthenticated OpenRouter catalog returned compatible listings. Live account calls, ChatGPT eligibility, saved credential renewal, real provider output, OneDrive sync and physical terminal appearance remain unverified. No paid inference or private account testing. The first release is for Windows x64 with Node 26 or newer. See README.md for the tested workflow and limitations.
