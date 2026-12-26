# Changes

## 1.13.65 (26 December 2026)

- **Unified Fast Onboarding on Desktop & Phone:** Both Desktop and Phone (`app.kalamobhala.com`) now share the exact same streamlined first-run flow: Sign in with Google or Microsoft → Optional Raptor Write backup import (with auto-advance and automatic cloud sync) → Background Cloud Sync folder picker (newest projects synced first) → Your AI Key (1-click OpenRouter or direct OpenAI / Anthropic / Google / xAI keys) → Starter project & subject setup with optional collapsed Example Projects accordion.
- **Instant Document Creation & Smart Auto-Naming (Desktop & Phone):** Creating a new document opens immediately with the cursor in the editor and an inline 1-line `Doc name` field, automatically naming the document from your first 1–3 words if left blank.
- **Cleaner Phone Project Binder:** Single-item binder selection, split `+` (New: Camera, Dictate, Document, Folder) and `↓` (Import: Audio, Camera, Document, Folder, Image) menus with adaptive most-used sorting, direct Trash deletion, and `Recycle bin` in the project menu.
- **Improved Word (`.docx`) Math & List Import:** Cleaner Word equation import and sequential ordered lists so imported Word documents open directly in Formatted view, plus universal busy loading indicators across Chat, AI Pictures, Read Aloud, and Setup.

## 1.13.43 (24 December 2026)

- **Reliable HTTPS on Every Windows, Mac & Linux Machine:** Bundled Mozilla's official CA certificate store (`kalamo/cacert.pem`, MPL-2.0) alongside the OS certificate store across all outbound HTTPS requests (Check for Updates, Google Drive, OneDrive, AI Chat, Voice, and Image downloads). Fixes `[SSL: CERTIFICATE_VERIFY_FAILED] unable to get local issuer certificate` on fresh Windows laptops.

## 1.13.42 (24 December 2026)

- **Out-of-the-Box Google Drive Sign-In on Desktop:** Fixed `"client_secret is missing"` on fresh Desktop installs (Windows, macOS, Linux) so new users can sign in to Google Drive immediately with zero manual setup.
- **Clearer Update-Check Diagnostics:** When Check for Updates cannot reach GitHub (e.g. firewall, antivirus SSL inspection, or timeout), Kalamo now displays the exact underlying reason.

## 1.13.41 (23 December 2026)

- **Spoken Punctuation & Safe Math/Science Symbols (10 Languages, Desktop & Phone):** Dictated punctuation commands (`comma`, `full stop`, `decimal point`, `colon`, `semicolon`, `question mark`, `exclamation`, `new line`, `new paragraph`, smart `quote` / `double quote`, `dash`, `m dash`, `back slash`, `open/close braces`, `pipe sign`) and safe math/science symbols (`degrees Celsius`, `plus or minus`, `divide sign`, `multiply sign`, `reversible arrow`, `therefore symbol`, `pi symbol`, `ohm symbol`) convert cleanly across English, Afrikaans, Dutch, German, French, Spanish, Portuguese, Italian, isiZulu, and isiXhosa — with `"literal <word>"` escape and a Settings toggle.
- **In-App Mobile Prose Dictation (`🎙`):** New header microphone button on the phone supporting both Free phone speech recognition and direct AI dictation (OpenRouter, OpenAI, or Google Gemini) wired to the spoken-punctuation layer.
- **Mobile Settings Returns Directly to Your Open Document:** Exiting Mobile Settings now takes you straight back to the document you were editing instead of returning to the Projects screen.
- **Math Dictation Comparison Upgrades:** Added `greater than` / `less than`, reversed phrasing (`is equal (to) or greater than`, `greater or equal`), and spoken small numbers.

## 1.13.37 (22 December 2026)

- **Multi-Language Read Aloud (Desktop & Phone):**
  - **Offline Neural Voice Packs:** Downloadable commercial-safe Piper neural voices cached in-browser — including **South African Afrikaans (`af_ZA-google-medium`)**, English, Dutch, French, and German — with SHA-256 verification, fast look-ahead streaming, loading spinner, and local `.onnx` import.
  - **Multi-Provider AI Read Aloud:** Stream natural voices via OpenRouter, OpenAI direct, or Google Gemini direct with strict verbatim reading.
  - **Read Aloud Language Picker Popup:** Choose the spoken language right when pressing Read Aloud (with searchable 47-language AI selector and Afrikaans spoken Math/Science localization), plus offline language auto-detection and cursor-to-end reading.
- **Math & Science Editor Polish:** Short inline `$ 4x $` conversion, one-tap `$`/`$$` Block ↔ Inline toggle, unified crisp SVG icons across Desktop and Phone, single-submenu Mobile Math Bar toggle, and `/sci` domain preservation.

## 1.13.26 (18 December 2026)

- **MS Word–Style Contextual Math & Unified Science Ribbons (Desktop & Phone):** Auto-swapping Math & Science toolbars with all 11 structures, categorized symbols, My Equations, Tab slot jumping, collapsible toolbar toggle, and MS Word `.docx` OMML equation import.
- **Offline Math & Science Step Checker + Student Tutor & Teacher Marking:** Deterministic offline algebraic, physics unit-arithmetic, and chemistry atom-balance verification alongside Socratic Student Tutor hints and CAPS Teacher Marking tools.
- **Reclaimed Editor Space:** Consolidated top bars (removed Bar B, moved Document Name & Lock into Bar A, moved Save status & Version History to the footer).

## 1.13.23 (10 December 2026)

- **Multiple Libraries (Desktop & Phone):** Optional **Multiple Libraries** mode (**Settings → Global → Libraries**, off by default) with a resizable **Libraries Binder** on Desktop and **Libraries pill** on Phone. Every library has 100% isolated settings, appearance, tools, languages, backup folder, Cloud Sync folder, prompts, model collections, and AI keys, with one-click full duplication and a built-in No-Folder-Sharing safety rule.
- **Unified Two-Way Cloud Sync (Google Drive & OneDrive):** Bidirectional sync across Desktop and Phone ([app.kalamobhala.com](https://app.kalamobhala.com)) with `_CloudSync` folder naming, priority-ordered active-document sync, background multi-library sync, Cloud X ↔ Y handoff prompts, and content-hash lineage fast-forward sync (eliminating unnecessary conflict copies when switching clouds).
- **Per-Project Sync Status Dots (Desktop & Phone):** Clickable single colour dot per project (**Green** = synced, **Orange** = unsynced changes, **Red** = never synced) that prioritizes and triggers sync (or queues next if sync is busy).
- **Restore Screen for Safety & Recovery Copies (Desktop):** View, non-destructively restore, or delete `.kalamo/safety` and `.kalamo/recovery` copies directly from the binder.
- **Direct AI Provider Keys on Phone:** Use OpenAI, Anthropic (Claude), Google (Gemini), and xAI (Grok) keys directly on the phone alongside OpenRouter (kept locally on the phone only).
- **Chat in a Separate Browser Tab (Desktop):** Pop out Chat into its own browser tab with automatic close/warning on Quit.
- **Library & Global Settings Concertina + Floating Workspace Polish:** Collapsible **Library** and **Global** Settings sections (with Library-only Reset), floating Settings/Prompts/Models/Gallery windows that auto-refresh on library switch, independent Editor & Right Split Pane Zoom, Table Borders on/off (screen, print/PDF, DOCX/ODT/EPUB), and Windows read-only `.git` fix when emptying project Trash.

## 1.12.26 (1 December 2026)

- **Desktop & Phone synchronization:** Desktop and mobile companion ([app.kalamobhala.com](https://app.kalamobhala.com)) unified under version 1.12.26.
- **Clean and simplified upgrading:** One-click in-app update checks, automated verified installation, and clean restart. Your writing, settings, and project files are always preserved.
- **High-speed offline math engine:** Built-in high-performance core for instant formula typing and LaTeX translation without internet.
- **Interactive Math, Graphs & Voice:** Typeset formulas (`/math`), plot interactive function curves (`/drawgraph`), use Euclidean geometry and municipal tariff templates, and speak equations with Math Voice (`/dictatemath`).
- **Privacy-first design:** Offline by default with zero background telemetry or external data collection.

## 0.85 (November 2026)

- **Mathematics & LaTeX in the Editor (KaTeX):** Typeset beautiful mathematics with offline KaTeX rendering. Insert display block equations (`$$` or ````math`) and inline formulas (`$...$`) via the toolbar `∑` button, `/math`, or keyboard shortcuts.
- **Unified Math Commands & Starters:** Access all math workflows from `/math` autocomplete (`/math`, `/geometry`, `/graph`, `/tariff`, `/dictatemath`, `/mathguide`), with an equation starter palette (quadratic, trigonometry, geometry, finance, calculus, integrals, matrices).
- **Interactive Function Plotter (/drawgraph):** Insert Cartesian function plots with multiple curves, domain/range scaling, asymptotes, coordinates, turning points, and automatic grid rendering in pure SVG.
- **South African CAPS Curriculum Templates:** Built-in two-column Euclidean Geometry Statement & Reason (`/geometry`) proof tables with angle hats and South African CAPS reasons, plus Municipal Stepped Tariff (`/tariff`) calculation tables with ZAR currency formatting.
- **Math Voice (Read Aloud & Voice-to-Math Dictation):** Read Aloud (`Alt+A`) speaks math equations naturally in plain pedagogical English instead of raw LaTeX. Voice-to-Math (`/dictatemath`) converts spoken formulas into LaTeX with a real-time visual KaTeX preview, manual edit pause toggle, and clean insertion.
- **Comprehensive Math & LaTeX Guide in Split View (/mathguide):** Opens a side-by-side reference manual with searchable snippets, South African CAPS curriculum geometry reasons, and a "+ Save copy to project" button to keep an editable guide in your binder.
- **One-Click Deletion:** One-click `[ Delete ]` buttons on math block, diagram, and graph hover bars, and a `🗑️` button on inline math floating edit pills.
- **Math Export to Word, OpenDocument, e-book & PDF:** Equations export as crisp, centered 2x vector-sharp images in MS Word (.docx), OpenDocument (.odt), and e-book (.epub), and vector-rendered in browser Print to PDF.

## Phone app 0.7.5 (17 November 2026, preview)

- **Kalamo Bhala on your phone:** open [app.kalamobhala.com](https://app.kalamobhala.com) in Chrome on Android and add it to the home screen. Projects, binder, editor, the `/` list with your prompts, ✦ AI, a chat over the document, `/image`, the example projects; works without internet and updates itself.
- **Photos of notes and printed pages:** Kalamo's own camera (zoom, tap to focus, page guide, check the pictures before Done), read by AI into one document; gallery pictures and documents (PDF, Word, Excel, PowerPoint, text) imported in the background.
- **Storage:** on the phone for everyone; Google Drive shared with the desktop for invited testers while Google reviews the app.
- The phone app has its own version numbers; the desktop stays at 0.71. Details: [GUIDE.md](GUIDE.md#13-kalamo-bhala-on-your-phone-preview).

## 0.71 (November 2026)

- **Modes: four levels of complexity (B28):** Choose between *Just Write* (minimal, clean screen), *Writer's Desk* (focused on drafting and revising), *Studio* (expanded tools), and *Book Master* (full feature set with chapter pipeline, worksheet wizard, and detailed trackers). Tucked features remain accessible in a More (⋯) menu on each toolbar. Choose your mode during setup or anytime in Settings → Mode.
- **Show imported HTML & 3D viewers (B27):** Imported `.html` files (such as 3D model viewers) can now be viewed in an isolated, read-only offline sandbox via an `HTML view` toggle in the editor, with bundled `three.js` r128 and `OrbitControls`.
- **Worksheet wizard docking:** Dock the worksheet to the right-hand pane or float it for seamless chapter planning while writing, with built-in templates for Academic Research and Business Reports.
- **Sub-numbered lists:** Support for indented multi-level numbering (`1`, `1.1`, `1.1.1`, `1.1.1.1`) up to level 4 using Tab / Shift+Tab.
- **Safe picture pasting:** Pasting text with web image URLs now shows an approval banner ("Download into project" / "Leave out") with an option to remember your preference.
- **Split view formatting preservation:** Transferring text selections from the right-hand lookup pane (via the "Paste at cursor" popup or dragging) now reliably preserves headings, bullet lists, and ordered lists formatting on the editor window.

## 0.70 (November 2026)

- **Import more files:** drag almost any document onto the binder or use Import… on the Projects page.
  PDF (free reader on your computer; scanned pages or every page read by an AI model with a word check),
  Word (.docx), old Word (.doc, Word 97–2003), PowerPoint (.pptx: one document per slide or one document;
  titles, bullet points, tables, pictures, speaker notes), OpenDocument text (.odt), OpenDocument slides (.odp),
  Excel (.xlsx), OpenDocument spreadsheet (.ods), saved web pages (.html), Rich Text (.rtf),
  photos of notes (.jpg / .png / .webp), and iPhone photos (.heic).
  One document or one per heading/slide/sheet — your choice; originals kept and openable from the right-click menu.
  **Stop** keeps the pages already read; **Carry on importing** resumes a stopped PDF from the next page;
  **PDF page range**; imports run in the background — several at once, while you keep writing.
- **Export to Word and OpenDocument:** export a document, folder or project as **.docx** or **.odt**.
  Normal or manuscript layout (double-spaced, indented first lines, scene breaks, header with your name and page number),
  font choice, tables, pictures, optional title page. Tested in Microsoft Word 365.
- **Print and Export to PDF** for a document, folder or project, through your system's print dialog.
  One **Export…** item on the right-click menu opens the full Export dialog.
- **AI-generated pictures (B5):** the **Pictures** button in the top bar opens the Pictures window;
  `/image` in a document inserts a picture at the cursor; `/image` in the chat adds one to the conversation.
  Set a **picture style** per project (watercolour, pencil sketch, oil painting, photo… or your own);
  shown and changeable in every request.
- **Voice — dictation and read-aloud (B6):** a microphone button in the editor and every text box
  (the browser's free dictation, or AI dictation). **Read aloud** reads a selection, a document, chat messages
  or AI replies with the computer's voices or an AI voice. **Talk** switch in the chat: speak a message,
  hear the reply, then Kalamo listens again.
- **Version history (B14):** Kalamo saves a version automatically every 10 minutes while you write, when you
  switch documents, before an AI change and before Replace all. **Save a version** with a note at any time.
  The **History** window shows what changed and lets you restore; it floats so you can keep writing.
- **Reworked first run:** the setup wizard now asks first — guided setup or look around yourself.
  The guided path explains what the AI service is and sets a few key settings, ending with a numbered map of
  the screen. The wizard's last page offers to create a desktop shortcut.
- **One-click downloads:** this release and every future one also publishes the downloads without the version
  number in the name, so the README can always link to the newest file.
- **App icon and shortcuts:** Kalamo now has its own icon on every platform.
  Settings → **Create a desktop shortcut** adds it to the Windows desktop and Start menu, the Mac Applications
  folder, or the Linux desktop and application menu. The Mac download includes **Kalamo Bhala.app**.
- **Spelling — Show me fixed:** "Show me" in Spelling settings now shows the steps to follow in the browser
  you are using, with a **Copy address** button and a link to the guide section "Spell check in another language"
  (Chrome 157+ can no longer open its own settings pages from outside the browser).
- **Editor improvements:** paste text with pictures (from Word or some websites); merged table cells
  (Merge / Split); more than one line per cell (Enter); picture size (25 / 50 / 75 / 100 % or drag the corner);
  draggable borders between the binder, the editor, the split-view panes and the chat.
  Split view — **Insert at cursor** or **Append** puts the right-hand document into yours as one undo step.
- **Chat improvements:** search the open project (a switch sends only the passages that share words with your
  message — word search on your computer, no AI, no cost); saved prompts in the chat's `/` list;
  a prompt with its own model sends that one message on that model.
- **Worksheet wizard — Fill every empty section (B19):** lists the empty sections and the estimated cost,
  asks for a budget and a request limit, then writes them in order, pausing after each one for you to
  accept, edit, discard or stop.
- API keys are verified by an automated test to never appear in the library, backups, exports or what the browser is sent.

## 0.63 (November 2026)

- **Tables:** the ▦ button inserts a table; inside it, add or delete rows and columns; Tab moves between cells.
  Saved as ordinary Markdown tables.
- **Pictures:** the 🖼 button adds a picture (PNG, JPEG, GIF, WebP or SVG). It is kept in the project's *images* folder
  and included in backups and whole-project ZIP exports.
- **Four example projects:** schoolwork (Grade 8), university study (BA Psychology), a novel (*Salt and Signal*) and
  office documents (*Harbourside Logistics*: a report, meeting notes, a letter, a memo, a proposal). A new install
  starts with all four; **Examples…** on the Projects page adds one again. Your existing projects are not touched.
- **New here:** right-click a folder or the project → *New document here…* / *New folder here…*.
- Saving is more robust on Windows when another program (antivirus, OneDrive) briefly holds a file.

## 0.54 (November 2026)

- **Mac and Linux:** downloads for Mac (Apple Silicon and Intel) and Linux (x64 and ARM64), with Python included, like
  the Windows one. They pass every automated test on real Mac and Linux machines; no writer has used them yet.
- **Updates:** the weekly check works on every system; **Download and install** now works on Mac too. On Linux the
  pop-up opens the download page for now (one-click install there follows once it has been tested on Linux).
- **Your own browser:** Kalamo opens in your default browser, whichever it is (it no longer picks Chrome or Edge for
  you). Brave, Vivaldi and Opera are recognised, and Spelling → **Show me** opens their own language settings.

## 0.53 (November 2026)

- **New versions, automatically:** once a week Kalamo checks whether a new version is out (one small file from GitHub;
  nothing about you or your writing is sent). A pop-up tells you what is new, with **Download and install**: Kalamo
  downloads it, checks it, unzips it next to your current folder and **restarts** in the new version in the same tab.
  Afterwards it offers to delete the old folder. **Remind me next week** hides the pop-up for a week.
- Settings → *About and reset*: switch the weekly check on or off, or **Check now**.

## 0.52 (November 2026)

- **Setup wizard** at the first start (and from Settings): import your Raptor Write full backup, or separate collection,
  prompt and project files in the right order; add and test your OpenRouter key, with step-by-step help to get one;
  check the defaults, including imported models that no longer exist on OpenRouter.
- **Starts where you left off:** Kalamo opens the project you had open last time (Settings → *Start Kalamo with*: the
  last project, the Projects page, or a new project).
- **Quit closes the tab** as well as stopping Kalamo.
- **New Settings:** groups on the left (Start and folders, Appearance, Writing and saving, Spelling, AI, API keys,
  About and reset), no scrolling, and no Save button: every change is saved at once. Saving Settings no longer closes
  the open project. **Reset to defaults** keeps your folders, keys, prompts and writing.
- **Browse…** for the library and backup folders (or type the path).
- **More colour schemes:** Dark, Light, Follow the system, High contrast, Forest, Lavender and Sky, besides Walnut and
  Sand.
- **Spelling: Show me** opens the browser's language settings, where you add a language's dictionary.
- **Sign in with OpenRouter:** approve Kalamo on OpenRouter and the key is made and saved for you; nothing to copy.
- **API keys in Settings**, also for **OpenAI, Anthropic (Claude), Google (Gemini) and xAI (Grok)** if you want to use
  them directly: choose the provider first, then its models. Their cost is shown as an estimate.
- **Better Continue and Revise Selection:** they write in your voice, follow your `[notes]`, don't repeat your text or
  wrap the story up, and Continue reads the text after the cursor when you write in the middle of a chapter.
- **Keyboard shortcuts per prompt:** choose each prompt's key, also for the standard prompts.
- **Selection bar:** select text and the prompts that use it appear under the selection.
- **A prompt's model is gone?** Kalamo offers a replacement (or lets you choose one) and then carries on with your run.
- **Trash:** deleted documents and projects can be seen, restored (never over another file, with the deletion time in
  the name) or deleted for good.
- **Rename** a document by clicking its name above the editor; **Rename** and **Delete** in the binder's right-click menu.
- **Run dialog:** the Input tab shows only the variables the prompt uses; the Model tab shows what an empty temperature
  or length means; new standard collections start at temperature 0.7.
- After a Raptor Write import, its prompts and collections can be added to your library with one click.

## 0.51 (November 2026): the first public version

Free, provided as is, without warranty. Bugs can be expected: keep backups of your writing.

- Projects, folders and documents in a binder; drag and drop; word counts that add up per folder and project.
- Rich-text editor on plain Markdown files; autosave, safety and recovery copies; notices changes made outside Kalamo.
- Split view; find & replace in a document, a folder or the whole project; spell check (Chrome's).
- AI through OpenRouter with your own key: prompt library and the `/` list (Continue, Revise Selection, Go and your own
  prompts), chat with `@` references and `{{variables}}`, summaries, past / present / future tense.
- Every AI feature starts on the free model router `openrouter/free`; standard collections Default, Free and Top Weekly
  (refreshed weekly); a model search box; estimated cost before and actual cost after every run; Stop; no automatic retries.
- The Future Fiction Academy's chapter workflow: a worksheet wizard (18-section template you can change) and a chapter
  pipeline (plan, draft, three audits, final candidate, accept, summary) with a budget limit.
- Raptor Write import (full backups, project exports, prompts and collections), with a word-by-word check.
- Backups (ZIP) and restore; exports to Markdown, plain text or ZIP.
- Portable Windows download with Python included: unzip and double-click.
