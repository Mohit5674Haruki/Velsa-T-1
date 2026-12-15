# Velsa 1.0.0

A personal Windows terminal assistant for notes, daily plans and AI chat in English, Hindi and Hinglish.

## Start here

Use Windows x64 with Node.js 26 or newer. The built project and Windows ZIP include runtime packages. Extract the ZIP into a fresh folder before opening it in Windows Terminal. Keep your current folder if you already have notes there. The source checkout build instructions are [below](#build-and-verify).

```powershell
.\velsa.cmd
```

Velsa resumes an available saved ChatGPT session first, then tries a configured OpenRouter key. With neither configured, she opens in **Local** mode. You can also choose a starting mode explicitly.

| Command | What opens |
| --- | --- |
| `.\velsa.cmd --local` | Notes, memory and list planning without a model connection |
| `.\velsa.cmd --local --session-only --still --text` | Temporary memory, no account lookup on launch, text graphics and reduced motion |
| `.\velsa.cmd --chatgpt` | ChatGPT sign-in or a saved connection, subject to eligibility |
| `.\velsa.cmd --openrouter` | OpenRouter setup with hidden key input |
| `.\velsa.cmd --demo` | Scripted examples using invented data |
| `.\velsa.cmd --doctor` | Offline installation checks with a temporary database and disposable notes |
| `.\velsa.cmd --version` | Installed application version |

Use **/stats** to see the active connection and reported usage, **/memory** to inspect or correct saved details, **/help** for controls and **/exit** to close. Say **use ChatGPT**, **use OpenRouter** or **use local** to switch. Switching clears model context and leaves the visible transcript. At a key or sign-in prompt, type **use local** to work offline. AI chat uses your provider account. Review the displayed plan or prices before choosing a model.

## Try a daily plan

1. Start with `.\velsa.cmd --local`. Say **Remember that I prefer two priorities in my daily plans**. Check **/memory**, exit and reopen. Memory normally lives in `%LOCALAPPDATA%\Velsa` and is shared by installations under your Windows account. If temporary memory is active, it lasts only for this run.
2. Put a UTF-8 file named **Tasks.md** in the **workspace** folder next to **velsa.cmd**. Use a new name if one already exists. You can also [create it from the terminal](./START-HERE.txt).
3. Try **Plan my day from Tasks.md and save it as Today.md**. Review the diff. To change the proposed plan, say **change line 3 to 2. Review design at 2 pm**. Press Esc to cancel or say **yes, save it** to approve the latest preview. Read the result with **read Today.md**.

Example Tasks.md

```text
- Review design
- Invoice due at noon
- Organize photos
- [x] Book appointment
```

Local planning uses one task per line from a single .txt or .md. It skips headings and completed checkboxes, promotes explicit urgency and common English due markers, and preserves order within each group. The default is three priorities. Choose one to nine. Other open items go under **Later**. This is a list organizer with no calendar access or time scheduling. Try **read Tasks.md** followed by **plan my day from it**. Local memory can also answer direct questions such as **What is my favorite color?** or **Mera naam kya hai?** when you have saved that topic.

For a connected plan, Velsa displays any saved priority limit in the sharing question. Approval includes that number alongside the specific documents. Personal memories and chat history otherwise stay out of document turns, apart from the selected reply language. Pause memory to omit these preferences. Sharing and writing each have their own approval. **--session-only** still permits explicit workspace saves. Sensitive-content screening is limited.

### Troubleshooting

- If a connection fails, say **use local**. Velsa does not resend your last request or switch to a billable model automatically.
- If a save is blocked, use `.\velsa.cmd --doctor`. Check the destination name, folder permissions, lock status and Windows transactional file support. Verify the file yourself before retrying an uncertain save.
- If the display looks broken, restart with `--text --still`. Use at least 36 columns and 12 rows. A wider terminal gives more room for diffs.
- If Emma returns on startup, it is a saved preference. Press F2 to disable it on the connected screen. The mode stays paused on unsupported models.

## Guided tasks and follow-ups

- Try **list files**, **open the second one**, then **summarize it**. Search results reuse a number for each matching document. If the choice is unclear, reply with the file number. **Compare both**, **दूसरी वाली खोलो** and **change line 2 in it to Lunch** also work in context.
- Try **Plan my morning from Tasks.md and save it as Today.md**. Velsa checks the destination first. Approve sharing the listed sources once, review the proposed file and separately say **yes, save it**. **Rewrite Note.md in plain English** works on an existing note. A file changed during drafting requires a fresh preview.
- **Draft a birthday card and save as Card.md** uses one foreground model request without document input. **Make it shorter** at a preview asks before sending that draft for another model pass. **Revise: …** remains local. Model drafting uses isolated context, the selected language and normal provider usage. Invalid or incomplete drafts never authorize a write.
- Say **save it** after a completed reply to choose a filename. Ask **Is Emma on?** or **Which model is active?** for local status. Ordinary chat receives the PC clock and current mode settings. Unrelated turns clear short file references.

## M6 · Preview and save a workspace note

Run **.\velsa.cmd**. Try these in local mode or connected chat. Saving an AI reply requires a completed reply first. Previews and saves run locally, without an extra model call. The offline demo still simulates edits.

| Say this | Preview |
| --- | --- |
| Create Note.md: Read chapter 1 | New UTF-8 file |
| Change line 1 in Note.md to Read chapter 2 | Replace just that line |
| Replace "chapter 1" with "chapter 2" in Note.md | Replace one exact, case-sensitive match. If several match, choose a line. |
| Append to Note.md: Call Ana | Add a line |
| Update Note.md: New plan | Replace the whole text of an existing file |
| Save it as Today.md | Create a file from the immediately preceding completed model reply, including its original formatting |
| Is plan ko Today.md mein save karo | Save the preceding plan as a new file |
| "My Notes.txt" में लिखो: कल की योजना | Create a Hindi note |

1. Review the filename and diff. Removed lines start with **−**, added lines with **+**. Numbers refer to the old and new text respectively. Escapes such as **\r\n** and **\t** show line endings and tabs. Unchanged gaps show a count. Use PgUp or the mouse wheel to review long changes.
2. To change the proposal, say **revise: new wording**. The preview identifies what this will change. A line edit, replacement or addition stays confined to that part. A whole-note draft can be rewritten in full. Say **change line 2 to Lunch** to edit a specific line of the proposed text while retaining earlier changes. Each revision needs fresh approval.
3. For a model-assisted revision such as **make it shorter**, review the sharing prompt. On a narrow edit Velsa offers to share the selected wording only. You can still cancel before sharing or at the new preview.
4. Say **yes, save it** or **haan save karo** to approve the current preview once. Esc, Ctrl+C or an unrelated answer cancels it. Sharing approval alone cannot save anything.
5. Wait for **Saved and verified**. If the file or destination folder changed, request a new preview. If a save is unverified, check the actual file before retrying. At startup and before another save to that note, Velsa checks pending records against disk without repeating the write.

Only one **.txt** or **.md** under **workspace/** per preview. Use the exact relative name, including case, with existing folders and up to six subfolder levels. Quote names with spaces. No project edits, deletes, moves, bulk changes or extra write permissions in Full Access or Autonomous mode. Create never replaces an existing file. Files are limited to 32 KiB. A preview can include up to 512 removed and added lines combined. Existing UTF-8 BOMs are retained. Whole-text updates preserve mixed line endings on matched rows and use the first newline style for new rows. An existing final newline is retained.

Windows saves require a volume with transactional file support. Velsa stages the file in the destination folder, checks for conflicts, commits and verifies the resulting bytes. If the transaction is unavailable, saving stops. [Microsoft describes compatibility limits for Transactional NTFS](https://learn.microsoft.com/en-us/windows/desktop/FileIO/deprecation-of-txf).

Approved operations leave a small local receipt under **.velsa/** with the operation ID, relative filename, SHA-256 digest and status. Receipts contain no file body. These records and approved workspace writes persist even in session-only mode. OneDrive may sync the project. Avoid sensitive content. Screening is limited. A sync tool or another editor can still change a file after verification.

To replay an offline terminal preview and conflict with a temporary note, run from the project folder in PowerShell.

```powershell
npm.cmd run build
$env:VELSA_REVIEW = '1'
try { node --test --test-name-pattern "terminal review" dist/tests/edits.test.js }
finally { Remove-Item Env:VELSA_REVIEW }
```

## M5.6 · Natural conversation and speech preparation

Run **.\velsa.cmd** and choose a model. Ordinary chat uses the same Velsa identity on ChatGPT and OpenRouter. Ask for an exact quotation, Markdown or code when the formatting matters. Live chat keeps the provider's original words in its bounded context and simplifies headings and emphasis for ordinary terminal prose. The terminal still removes control characters. The offline demo remains scripted.

| Try in connected chat | Expected behavior |
| --- | --- |
| emaa chalu karo | Enable Emma on a supported model. Repeating an enable request keeps it on. |
| एम्मा चालू करो, then on the next turn “turn it off” | Change the same setting without repeating its name |
| shwo stats and pause animation | Apply both display settings locally |
| set reasoning | Choose an effort on the next turn, such as high |
| search workspace | Enter a literal search term on the next turn. Esc drops the pending question. |
| कोड में FooBar खोजो | Search source locally with the original term |
| Read "Week One.md", then on the next turn “summarize it” | Read the file again and ask before sending the captured text |
| memory mein Coffee dhundo | Search local memory |

Short commands use a local vocabulary and limited spelling correction. Only command words are corrected. Some ambiguous settings prompt for a choice. Quoting an example, asking about Emma or mentioning a command in a file does not authorize a mode change. Use direct wording for sensitive requests. The optional shortcuts include **/home**, **/stats**, **/help** and **/model**.

For some less direct display or file listing requests, such as “make the orb stay still”, Velsa can use one foreground request to the selected model. Normal plan or API usage applies. It gets just the current request and a fixed set of choices. Review the proposed control or local listing and answer yes or no on the next turn. Esc clears the proposal. A model cannot grant access, approve sharing, change memory or execute arbitrary commands. Unrecognized phrasing can still go to ordinary chat. No background model calls were added.

### Speech text for future playback

**There is no recording or audio playback.** The response processor in **src/core/response.ts** exposes the original, display and speech text. It can emit sentences before the stream finishes. For example, **Your battery is at 85%.** becomes “Your battery is at eighty-five percent.” Code blocks stay on screen. Speech uses a short cue, shortens links to hostnames and paths to filenames, and expands common numbers, dates, times, units and operators. Slash dates use day/month/year. Devanagari sentences use Hindi number words. Latin-script Hinglish uses English number words. Unusual notation and mixed scripts may need pronunciation review. Use the displayed code or original text for technical details.

## Session modes and scrolling

Say **enable autonomous mode** or use **/autonomous** to run up to eight local list, read or search steps separated by “then”. Try **List files then search workspace for invoice**. Esc cancels the task. Ask questions involving model sharing separately.

Say **enable full access** or use **/fullaccess** to include additional eligible text, code and script files inside velsa -1. Try **read project/package.json** or **read tests/editor.test.ts**. This mode is read-only. The reader excludes hidden items, links, dependencies, private state and sensitive files it recognizes. File sharing requires approval in both modes. Say **disable autonomous mode** or **disable full access** to turn either off. Both start off each session. M6 saves always use the separate workspace preview flow.

Use the mouse wheel or PgUp and PgDn to scroll the current conversation. Esc jumps to the latest message when idle. Hold Shift to select text in Windows Terminal.

## M5.5 · Recursive search and source review

After choosing a model, ask **Could you show me what’s in my workspace?** or **Show your source files**. Velsa lists the files locally. For a question like **When is the invoice due based on my files?**, she searches locally and asks before sending the matching excerpts. Say **Yes, go ahead** to approve or press **Esc** to cancel. **/workspace** and **/project** are optional shortcuts.

| Try this | What happens |
| --- | --- |
| Search workspace for invoice | Search documents up to six subfolders deep |
| Read "plans/week one/notes.md" | Open a nested workspace document locally |
| Search your code for Emma | Search approved source files with line numbers |
| Search docs for memory | Search README.md, PLAN.md and CODING-PLAN.md |
| Scan your own folder | List workspace documents and approved project files locally |
| Scan your whole folder for Emma | Search the workspace and approved project files locally |
| Read src/terminal/orb.ts | Show the source locally |
| Explain your architecture | Prepare numbered excerpts from six modules and ask before sharing |
| Suggest improvements to your code | Use the same overview to request suggestions |
| How does src/terminal/orb.ts animate the logo? | Ask about the full named file after approval |

Use **project/README.md** for Velsa's README. An unqualified README.md means your workspace document. Project paths begin with **project/** and **src/** is shorthand for approved source files. The reader uses a fixed list in WorkspaceReader.cs. Provider, sign-in, key and vault implementations, dependencies, personal memory data and arbitrary files outside the workspace are excluded. Approved memory source files describe the implementation. They contain no personal database records.

Source and project inspection remain read-only. The approval prompt distinguishes excerpts from full files. Approve only if the named files are safe to send to the displayed provider. Excerpts cover declarations and wiring and may miss implementation details. For a focused review, name a source file. The project reader accepts up to 64 KiB per file and 48,000 combined characters for project-only requests. For mixed requests the 16,000-character workspace limit applies. Search displays up to 20 matching lines per area.

## M5 · Read-only workspace

Put documents in **workspace** inside **velsa -1**. Start **.\velsa.cmd** and choose a model if prompted. These are examples using your own filenames. The offline demo still uses invented data.

| Try this in live chat | Result |
| --- | --- |
| Show my files or /workspace | List supported documents locally |
| Search workspace for invoice | Show up to 20 matching lines with filenames and line numbers |
| Read tasks.md | Display the text locally |
| Read "My Notes.txt" | Use quotes around filenames with spaces |
| Compare tasks.md and calendar.txt | Verify both, show the provider and ask before sharing |
| Plan my morning from tasks.md | Ask the selected model about a named document |
| Files dikhao or tasks.md padho | List or read locally |

For a document question, say **yes** or **share once** to send the question and the full text of the listed files as captured at read time. Press **Esc** to cancel. Any other answer also cancels. If a file changed after the prompt, cancel and ask again for the latest version. **Tab** shows steps. The source line identifies the files supplied. Verify the model's conclusions against the originals.

Local list, search and read actions make no model request. A shared question uses one inference request. Document questions use an isolated context. Language and a disclosed daily priority limit are the only saved preferences used here. Neither the document contents nor the response are added to later chat requests or saved chats. After an approved question, name the documents again for a new question. A direct local read also supports an immediate “summarize it” follow-up with fresh approval. Text remains visible on screen. Keep sensitive files out of the folder. Credential screening is incomplete and the Desktop folder may sync through OneDrive.

- Use UTF-8 .txt, .md, .csv or .json files. Keep names simple and at most 96 characters. Use relative paths only. The reader skips hidden files, linked files, cloud placeholders, reserved folders and files flagged by sensitive-content checks. Only the M6 preview flow can write eligible text and Markdown notes. Files cannot be executed.
- Limits are 512 workspace entries across six subfolder levels, eight named documents per request, 32 KiB per file and 16,000 combined characters for direct reading or model questions. Search uses literal case-insensitive text up to 100 characters.
- The Windows build uses the .NET Framework 4.x 64-bit C# compiler installed on this machine. The build creates the workspace if missing. The helper checks the opened file handle and rejects reparse points. See Microsoft's [CreateFileW reference](https://learn.microsoft.com/en-us/windows/win32/api/fileapi/nf-fileapi-createfilew) for the Windows flags used.

## M4.5 · Hybrid memory

Normal startup keeps existing memory settings. Close other Velsa windows before upgrading. To encrypt the existing local database, run **.\velsa.cmd --encrypt-memory** once in this folder and check that **show memory** says **Encrypted memory**. Future runs use **.\velsa.cmd**. The upgrade replaces the local storage format. Older versions cannot open it. The key is kept separately in Windows Credential Manager under Velsa.Memory / database-v2. Losing that key loses access. If opening fails, Velsa uses temporary memory with a warning. Existing backups and older copies are outside this upgrade.

The upgrade stores an AES-256-GCM encrypted snapshot inside the same SQLite file and uses an in-memory working copy. It does not protect an open terminal, data sent to a provider, or other software running as the same Windows user. Larger databases use more RAM and take longer to rewrite.

| Say in connected chat | What happens |
| --- | --- |
| Learn from this: Everyone at home calls me Ari | One request sends the supplied passage to the selected model without recent messages or other memories. Normal usage limits apply. The model can propose one preference or personal detail. |
| Save suggestion | Confirm the proposed fact on your next turn. Review it first. Say **discard suggestion** or send another message to drop it. |
| Search memory for coffee | Local matching includes related words such as espresso and latte. A small fixed vocabulary covers some English, Hindi and Hinglish terms. |
| Change my favourite colour to lilac | Update a matching saved topic. Recognized spelling and language variants share an entry. Other duplicates may need manual correction. |
| Save this chat | Requires encrypted storage. Replaces one saved snapshot with completed recent exchanges within the 12,000-character history limit. No automatic transcript logging. |
| Resume last chat | Restores the snapshot for the same provider, replacing recent model context. The next chat request shares it with the current model. Check your account before resuming. |
| Forget saved chat | Deletes the snapshot and resets recent context. Clearing the screen alone leaves the snapshot intact. |

Memory corrections, expiry and deletion invalidate the saved chat. Pausing memory blocks chat saving and resuming. Avoid saving private material. Credential detection is incomplete. The local vocabulary is limited and the assistant can miss or misunderstand facts. AI-assisted extraction is optional and never runs in the background.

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

The only memory storage exception outside this project is **%LOCALAPPDATA%\Velsa\memory.sqlite** and SQLite transaction files. The database is shared by Velsa sessions under the same Windows user and remains unencrypted until you opt into the M4.5 upgrade. By default it stores selected details and observation counts. Avoid sharing secrets. Filtering is incomplete. Up to five matching memories within 900 characters, plus an explicit language preference, may be included with a prompt to the active model. Expand Tab for counts.

**--session-only** uses temporary memory and skips the personal database. Demo mode stays separate. If the database cannot open, the terminal shows a session-only warning.

## Quick mode

In ChatGPT chat, say **quick mode** or type **quick** in the model picker. On upgrade, a previously saved ChatGPT choice starts in Quick mode if the catalog offers a suitable option. Velsa prefers an explicitly listed Instant model, then a light effort on the current model, then a listed mini model or another model with a light effort. A fresh manual model selection overrides Quick and is remembered. No priority tier or paid OpenRouter fallback is requested.

Press **F2** or type **/emma** to toggle high effort. The preference stays on across replies, cancellations, chat clears and restarts when Windows preferences are available. Session-only mode keeps it until exit. Emma pauses on unsupported models and resumes when supported. In Quick mode, if the current model cannot request high effort, Velsa shows the first supported ChatGPT alternative before you send. Press F2 again to turn Emma off. Tab shows the actual model requested and time to first text. Timing varies with the provider.

## Live terminal · M3.5

After connecting to a provider, select a model by number or with the arrow keys and Enter. Type a search term and press Enter to filter the catalog. Use **all**, **next**, **back**, or Escape to leave a mid-chat picker. Search for **high** to find models advertising high effort. Review pricing before choosing any paid listing.

Windows Credential Manager holds one recent model choice. On a matching connection, a still-available ChatGPT model or free OpenRouter listing returns to the large orb and greeting. Paid OpenRouter selections need a fresh choice after restart. No chat is sent on startup.

| In live chat | Effect |
| --- | --- |
| **Help** or **/** | View controls or search the shortcut menu |
| **Change model** | Search and switch on the current provider |
| **Reasoning low**, **reasoning medium**, **reasoning high**, **reasoning auto** | Request an advertised effort or return to the provider default |
| **F2** or **Emma chalu karo** | Keep requesting high effort and an additional self-check until toggled off. This may use more allowance. |
| **/home** or **Show the big orb** | Return to the startup greeting without clearing chat. Press Esc or send a message to return. |
| **Tab** or **show details** | Expand the latest reply's provider, model, requested effort, token counts and cost information |
| **Show stats** or **hide stats** | Toggle reported session tokens, last cost, activity and recent history size in characters |
| **Pause animation**, **resume animation**, **text orb**, **sixel orb** | Adjust the display |
| **Esc** | Stop a reply or return from the model picker when a model is active |

Effort is requested, not independently measured. OpenRouter reports general reasoning support, so individual providers may reject levels. ChatGPT options depend on its model catalog. Local control sequences and bounded workspace steps are supported. Automatic provider switching and Turbo remain future work.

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
| `/home` | Show the greeting and big orb without clearing chat |
| `/clear` | Clear chat and return to the greeting |
| Page Up / Page Down | Scroll through the last 60 exchanges |
| Ctrl+U / Ctrl+W | Clear the draft or delete the preceding word |

The minimum terminal size is 36 columns by 12 rows. The orb targets 30 fps. In either mode, add `--24fps` for lower terminal traffic. For a static orb, add `--still`. Use `.\velsa.cmd --text` for a text-only orb or `.\velsa.cmd --sixel` to explicitly request the Windows Terminal image version. Redirected output prints plain usage instructions.

## Build and verify

A fresh source checkout needs Node 26 or newer, npm, Windows PowerShell and the .NET Framework 4.x x64 compiler. Run `npm.cmd ci` followed by `npm.cmd run check` before first launch. After a source change, run the check again to rebuild. Run `npm.cmd run format` to apply formatting.

- `npm.cmd run check` checks formatting, strict types and lint, builds the CLI and runs the offline tests.
- `npm.cmd run bench` runs a 30-second synthetic load in an interactive terminal. It times first frame writes in six new processes, then input-to-write latency while streaming replies and animating the orb. Add `-- --24fps` to test the slower rate. The benchmark reports frame gaps, bytes per second and input latency. The measurements end at the terminal write callback. They exclude display latency.
- The launcher runs compiled JavaScript in `dist/`. The app entry is `src/cli.ts`. The keyboard, editor, layout and renderer are in `src/terminal/`. Scripted content is isolated in `src/demo.ts`.
- `npm.cmd run rehearse` reruns the release scenario in disposable folders with separate processes for learning and planning. It simulates both provider transports and exercises the actual Windows helper.
- `npm.cmd run release` builds the Windows x64 ZIP from named source files and locked production packages using the project npm cache. Run `npm.cmd ci` first to populate the cache in a new checkout. The script extracts and checks the ZIP. Private plans, workspace documents, receipts, credentials and user databases are excluded.

### Release evidence

The Windows rehearsal covered an actual restart with synthetic SQLite data, a different working directory, both simulated provider streams, an interrupted reply, cancellation, revision, verified bytes, long history, small screens and reduced motion. Live account sign-in and model quality require a separate account check. The original development folder also has PLAN.md and CODING-PLAN.md for project history.

## Replacing a rejected key

The model list is public. Velsa sends the key to OpenRouter with chat requests and explicit account checks. If OpenRouter rejects the key with HTTP 401, enter a replacement at the hidden prompt and pick a model again. Velsa leaves the transcript visible but starts fresh model context. Resend any question you still want answered.

The picker excludes Google, Gemini, Gemma and OpenRouter auto-routing listings. It puts Meta Muse Ember 1.1 first when its compatible free listing is available. Always check the displayed model and price before selecting.

After choosing a model, say **check limits** to query your daily OpenRouter free allowance. This calls GET /api/v1/key without a model request. Only the counts are displayed. HTTP 429 errors show a retry time if supplied. Velsa does not retry automatically.
