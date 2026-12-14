# Velsa

## M4 · Local memory

Run **.\velsa.cmd**. In live chat, Velsa recognizes common direct statements such as “My favourite colour is purple”, “I prefer short replies”, “We chose SQLite because it works offline” and “Mera naam Anya hai”. Automatic detection is rule-based and limited to common short phrases. Use **remember that ...** for details it misses. Review the saved entries with **show memory**.

| Say this in live chat | Optional shortcut |
| --- | --- |
| Show memory | /memory |
| Search memory for color | /memory search color |
| Remember that the project nickname is Iris | /memory add the project nickname is Iris |
| Correct memory 3 to violet | /memory edit 3 violet |
| Forget memory 3 | /memory forget 3 |

Say **pause memory** to stop learning and recall for the current run. Say **resume memory** to turn them back on. Each transition clears the model's recent context. The screen remains visible, and new chat messages still go to the provider. A restart restores normal memory behavior. Memory can pick up several short statements in one message, for example “My name is Anya and my favourite colour is blue.” Saved names are only recalled for relevant questions.

Use the actual entry number. Management commands run locally. Browsing lists up to 30 recent matches. Correcting, expiring or deleting a fact resets the recent chat context sent to the model. Your existing visible transcript stays on screen until you clear it. **Clear the conversation** clears temporary chat history and leaves saved memories intact. This cannot erase information already sent to a provider.

Say **speak only English** or **match my language** to change the language preference. The active model is responsible for following it. Recognized temporary details about today expire at local midnight. Unfinished task notes expire after seven days. Repeated requests for summaries can create a tentative style observation after three requests and 30 seconds of inactivity. Direct preferences override it. No background model calls are needed.

The only storage exception outside this project is **%LOCALAPPDATA%\Velsa\memory.sqlite** and SQLite transaction files. This is a local, unencrypted database shared by Velsa sessions under the same Windows user. It stores selected details and observation counts, without a full transcript. Avoid sharing secrets. Filtering is incomplete. Up to five matching memories within 900 characters, plus an explicit language preference, may be included with a prompt to the active model. Expand Tab for counts.

**--session-only** uses temporary memory and skips the personal database. Demo mode stays separate. If the database cannot open, the terminal shows a session-only warning.

## Quick mode

In ChatGPT chat, say **quick mode** or type **quick** in the model picker. On upgrade, a previously saved ChatGPT choice starts in Quick mode if the catalog offers a suitable option. Velsa prefers an explicitly listed Instant model, then a light effort on the current model, then a listed mini model or another model with a light effort. A fresh manual model selection overrides Quick and is remembered. No priority tier or paid OpenRouter fallback is requested.

Press **F2** for one high-effort request. In Quick mode, if the current model cannot request high effort, Velsa shows the first supported ChatGPT alternative before you send. Press F2 again to cancel. Tab shows the actual model requested and time to first text. Timing varies with the provider.

## Live terminal · M3.5

Run **.\velsa.cmd**. The first time, select a model by number or with the arrow keys and Enter. Type a search term and press Enter to filter the catalog. Use **all**, **next**, **back**, or Escape to leave a mid-chat picker. Search for **high** to find models advertising high effort. Review pricing before choosing any paid listing.

Windows Credential Manager holds one recent model choice. On a matching connection, a still-available ChatGPT model or free OpenRouter listing returns to the large orb and greeting. Paid OpenRouter selections need a fresh choice after restart. No chat is sent on startup.

| In live chat | Effect |
| --- | --- |
| **Help** or **/** | View controls or search the shortcut menu |
| **Change model** | Search and switch on the current provider |
| **Reasoning low**, **reasoning medium**, **reasoning high**, **reasoning auto** | Request an advertised effort or return to the provider default |
| **F2** or **Emma chalu karo** | Request high effort and an additional self-check for one reply on the selected model. This may use more allowance. F2 again disarms it. |
| **Tab** or **show details** | Expand the latest reply's provider, model, requested effort, token counts and cost information |
| **Show stats** or **hide stats** | Toggle reported session tokens, last cost, activity and recent history size in characters |
| **Pause animation**, **resume animation**, **text orb**, **sixel orb** | Adjust the display |
| **Esc** | Stop a reply or return from the model picker when a model is active |

Effort is requested, not independently measured. OpenRouter reports general reasoning support, so individual providers may reject levels. ChatGPT options depend on its model catalog. Emma here is a single request. Multi-step work, automatic routing, Turbo and conversation persistence remain future work. Plain language controls recognize specific phrases.

## Continue with ChatGPT

Run **.\velsa.cmd --chatgpt** or say **use ChatGPT** in live mode. Type **continue** to open OpenAI's browser sign-in. Review permissions there. If OpenAI grants plan usage and lists models, select one by number. Eligible requests use plan allowance or credits. Say **check limits** for the [usage settings](https://chatgpt.com/settings/usage).

Sign in once after updating from the earlier preview. Windows Credential Manager stores one ChatGPT registration and its renewable login. Access tokens stay in memory. Normal startup with **.\velsa.cmd** resumes a saved login and checks the current model catalog. No chat runs until you send a message. Velsa keeps selected M4 memories separately from chat history. Renewal uses an exclusive localhost port (48371) to prevent simultaneous updates across windows.

Say **sign out of ChatGPT** to remove the renewable login and request revocation. The host and client registration remain for future sign-in. If remote sign-out fails, disconnect Velsa in ChatGPT settings. Close any other Velsa windows to discard their in-memory access. Expired or revoked grants require a fresh login. **--chatgpt --session-only** skips saved login reuse and keeps the new session in memory.

Use **.\velsa.cmd --openrouter** or say **use OpenRouter** to switch back. Switching clears model context and keeps the visible transcript. No prompt is automatically resent. Use Escape to cancel sign-in. ChatGPT tool execution, automatic fallback and multiple accounts remain pending.

## Start an OpenRouter chat

Run **.\velsa.cmd --openrouter** from PowerShell. Paste your OpenRouter key into Velsa when the terminal asks. The key entry is hidden. You can also provide `OPENROUTER_API_KEY` in the process environment.

Choose a model by number after checking its listed token pricing. Then talk to Velsa in English, Hindi or Hinglish. Your requests and recent context go to OpenRouter once you send a message. After your first successful reply, Velsa saves a manually entered key in Windows Credential Manager. The conversation stays in this process. On restart, Velsa uses OPENROUTER_API_KEY first, then the saved key. Environment keys are never saved automatically.

Say **forget my API key** to disconnect and remove the saved entry, or **change my API key** to replace it after a successful reply. Both reset model context. A rejected replacement leaves the previous saved key intact. Use `velsa.cmd --session-only` to skip reading and writing the Windows store. Press Escape or Ctrl+C to stop a reply. Say **change model** to reopen the picker.

## Run the offline demo

Run `.\velsa.cmd --demo` to try the scripted workspace, memory and Emma scenarios. The examples stay in the demo session. For the most detailed pixel-art orb, use Windows Terminal. The greeting and compact orbs use animated stepped waves and glints in both palettes.

1. Type **Plan my morning**. After the sample reply, say **Show the details** or **Yes, save it**. The save request demonstrates a simulated file conflict.
2. Try **Check the project deadlines** or **Emma chalu karo**. You can also press F2 to compare lavender and Emma violet.
3. Say **Pause the animation** or **एनीमेशन रोक दो** to hold the current frame. **Resume the animation** starts it again.
4. Interrupt a reply with Ctrl+C or Escape. Say **Exit** to close the demo.
5. Paste `कल की योजना बताओ`, use Ctrl+J for a new line and type `Haan sir`. Check the cursor and try resizing while Velsa replies.

Type `/` to find optional shortcuts. Search with a few letters, move with the arrows and press Enter to choose. Tab completes the name. Escape closes the menu.

| Control | Effect |
| --- | --- |
| `/orb` | Switch between Sixel graphics and a text orb. Try this if the orb is missing. |
| `/motion` | Pause or resume motion. Both renderers animate by default. Add `--still` for a static logo. |
| `/conflict`, `/memory` | Preview a changed file or sample memories |
| `/stats`, `/help` | Toggle session details or show shortcuts |
| `/clear` | Return to the greeting |
| Page Up / Page Down | Scroll through the last 60 exchanges |
| Ctrl+U / Ctrl+W | Clear the draft or delete the preceding word |

The minimum terminal size is 36 columns by 12 rows. The orb targets 30 fps. In either mode, add `--24fps` for lower terminal traffic. For a static orb, add `--still`. Use `.\velsa.cmd --text` for a text-only orb or `.\velsa.cmd --sixel` to explicitly request the Windows Terminal image version. Redirected output prints plain usage instructions.

## Build and verify

Node 26 and npm are already installed on Mohit's computer. A fresh checkout needs `npm.cmd ci` followed by `npm.cmd run check` before first launch. After a source change, run the check again to rebuild. Run `npm.cmd run format` to apply formatting.

- `npm.cmd run check` checks formatting, strict types and lint, builds the CLI and runs the offline tests.
- `npm.cmd run bench` runs a 30-second synthetic load in an interactive terminal. It times first frame writes in six new processes, then input-to-write latency while streaming replies and animating the orb. Add `-- --24fps` to test the slower rate. The benchmark reports frame gaps, bytes per second and input latency. The measurements end at the terminal write callback. They exclude display latency.
- The launcher runs compiled JavaScript in `dist/`. The app entry is `src/cli.ts`. The keyboard, editor, layout and renderer are in `src/terminal/`. Scripted content is isolated in `src/demo.ts`.

See [the product plan](./PLAN.md) and [the coding handoff](./CODING-PLAN.md) for the next checkpoint.

## Replacing a rejected key

The model list is public. Velsa sends the key to OpenRouter with chat requests and explicit account checks. If OpenRouter rejects the key with HTTP 401, enter a replacement at the hidden prompt and pick a model again. Velsa leaves the transcript visible but starts fresh model context. Resend any question you still want answered.

The picker excludes Google, Gemini, Gemma and OpenRouter auto-routing listings. It puts Meta Muse Ember 1.1 first when its compatible free listing is available. Always check the displayed model and price before selecting.

After choosing a model, say **check limits** to query your daily OpenRouter free allowance. This calls GET /api/v1/key without a model request. Only the counts are displayed. HTTP 429 errors show a retry time if supplied. Velsa does not retry automatically.
