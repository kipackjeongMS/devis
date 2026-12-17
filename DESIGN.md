---
name: Devis
description: A glass review console for Azure DevOps pull requests and pipeline chains, with Copilot reviews in the loop.
# The dark theme (the default). Light values are under "Light theme" below and in web/style.css.
colors:
  ink: "#050505"
  ink-2: "#101010"
  ink-3: "#1b1b1b"
  glass: "rgba(16, 16, 16, .6)"
  glass-2: "rgba(42, 42, 42, .48)"
  glass-3: "rgba(56, 56, 56, .56)"
  glass-head: "rgba(12, 12, 12, .84)"
  glass-float: "rgba(16, 16, 16, .88)"
  well: "rgba(0, 0, 0, .42)"
  card: "rgba(255, 255, 255, .04)"
  control: "rgba(255, 255, 255, .05)"
  control-hover: "rgba(255, 255, 255, .075)"
  fill-hover: "rgba(255, 255, 255, .06)"
  fill-selected: "rgba(255, 255, 255, .08)"
  neutral-tint: "rgba(255, 255, 255, .06)"
  edge: "rgba(255, 255, 255, .12)"
  divider: "rgba(255, 255, 255, .07)"
  stroke-input: "rgba(255, 255, 255, .42)"
  text-1: "#f2f2f2"
  text-2: "#cbcbcb"
  text-3: "#959595"
  text-off: "#646464"
  accent: "#4cd6ff"
  accent-hover: "#7be2ff"
  accent-press: "#36b6de"
  accent-text: "#9eeeff"
  accent-tint: "rgba(76, 214, 255, .13)"
  accent-tint-2: "rgba(76, 214, 255, .22)"
  accent-glow: "rgba(76, 214, 255, .55)"
  on-accent: "#02101a"
  focus: "#9eeeff"
  success: "#5ee0a0"
  success-tint: "rgba(94, 224, 160, .13)"
  caution: "#ffd166"
  caution-tint: "rgba(255, 209, 102, .13)"
  critical: "#ff8fa0"
  critical-tint: "rgba(255, 143, 160, .13)"
  sev-critical: "#ff8fa0"
  sev-high: "#d0a8ff"
  sev-medium: "#ffd166"
  sev-low: "#5ee0a0"
  sev-nit: "#959595"
  add-bg: "rgba(94, 224, 160, .1)"
  del-bg: "rgba(255, 143, 160, .1)"
typography:
  display:
    fontFamily: "Segoe UI Variable Display, Segoe UI, system-ui, sans-serif"
    fontSize: "30px"
    fontWeight: 600
    lineHeight: "38px"
  title:
    fontFamily: "Segoe UI Variable Display, Segoe UI, system-ui, sans-serif"
    fontSize: "22px"
    fontWeight: 600
    lineHeight: "30px"
  body-strong:
    fontFamily: "Segoe UI Variable Text, Segoe UI, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 600
    lineHeight: "22px"
  body:
    fontFamily: "Segoe UI Variable Text, Segoe UI, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: "22px"
  label:
    fontFamily: "Segoe UI Variable Text, Segoe UI, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: "20px"
  caption:
    fontFamily: "Segoe UI Variable Text, Segoe UI, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: "18px"
  code:
    fontFamily: "Cascadia Mono, Cascadia Code, Consolas, ui-monospace, monospace"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: "18px"
  readout:
    fontFamily: "Cascadia Mono, Cascadia Code, Consolas, ui-monospace, monospace"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: "16px"
rounded:
  control: "6px"
  surface: "10px"
  pane: "14px"
  pill: "999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
  xxl: "32px"
  gutter: "8px"
  pane-pad: "24px"
components:
  button:
    backgroundColor: "{colors.control}"
    textColor: "{colors.text-1}"
    typography: "{typography.body}"
    rounded: "{rounded.control}"
    padding: "5px 12px"
    height: "32px"
  button-hover:
    backgroundColor: "{colors.control-hover}"
  button-accent:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
    typography: "{typography.body-strong}"
    rounded: "{rounded.control}"
    padding: "5px 12px"
    height: "32px"
  button-accent-hover:
    backgroundColor: "{colors.accent-hover}"
  button-accent-active:
    backgroundColor: "{colors.accent-press}"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.text-1}"
    rounded: "{rounded.control}"
  button-ghost-hover:
    backgroundColor: "{colors.fill-hover}"
  icon-button:
    backgroundColor: "transparent"
    textColor: "{colors.text-2}"
    rounded: "{rounded.control}"
    size: "32px"
  text-field:
    backgroundColor: "{colors.control}"
    textColor: "{colors.text-1}"
    typography: "{typography.body}"
    rounded: "{rounded.control}"
    padding: "5px 11px"
    height: "32px"
  badge:
    backgroundColor: "{colors.neutral-tint}"
    textColor: "{colors.text-2}"
    typography: "{typography.caption}"
    rounded: "{rounded.control}"
    padding: "0 6px"
    height: "20px"
  pane:
    backgroundColor: "{colors.glass}"
    textColor: "{colors.text-1}"
    rounded: "{rounded.pane}"
  pane-head:
    backgroundColor: "{colors.glass-head}"
    padding: "16px 24px 0"
  card:
    backgroundColor: "{colors.card}"
    rounded: "{rounded.surface}"
  flyout:
    backgroundColor: "{colors.glass-float}"
    rounded: "{rounded.surface}"
  dialog:
    backgroundColor: "{colors.glass-float}"
    rounded: "{rounded.pane}"
    padding: "20px 24px 24px"
  queue-row-selected:
    backgroundColor: "{colors.accent-tint}"
  pipeline-block:
    backgroundColor: "rgba(24, 24, 24, .92)"
    textColor: "{colors.text-1}"
    typography: "{typography.body-strong}"
    rounded: "{rounded.surface}"
    padding: "12px 14px"
    width: "248px"
    height: "88px"
---

# Design System: Devis

## Overview

**Creative North Star: "The Heads-Up Console"**

Devis is a heads-up review console. Smoked black glass panes hover over a faintly lit black field, and light marks what the machine is attending to: the open pull request, the focused control, a running pipeline. The desk metaphor still holds: the queue sits on the left, the open pull request reads on the right, and commands stay in a frosted head above the content. Only the material changed. Everything floats; the small chrome that opens over content is frosted.

The glass is restrained, because the content is code. Panes carry a smoked tint and a luminous hairline edge; rows, cards and badges inside them do not. Blur is spent only on small sticky and floating chrome. One emissive cyan is the only brand color, and it glows only where it signals state. Diffs, findings, severity and comments keep their own colors and stay the loudest things on screen.

In the desktop shell, a Windows 11 Mica backdrop (22H2 and later) tints the field with the desktop wallpaper, and the backdrop follows the chosen theme (see Light theme). Mica samples the wallpaper once, so it costs nothing per frame; `ADO_PR_OPS_BACKDROP=acrylic` opts back into the live acrylic blur, and `none` turns the backdrop off. Without a backdrop, the same field renders on solid ink.

The living reference is `web/design-system.html`. It renders the real `web/style.css`, so open it from the preview server to check any component. It is excluded from the packaged app.

**Key Characteristics:**
- Floating glass panes separated by 8px gutters of field, never edge-to-edge chrome.
- A solid near-black field with no gradient or grid. The field, the glass and the text carry no hue.
- Flat glass with one even hairline edge all the way around: no white wash, inner top sheen or brighter top edge.
- One emissive cyan, with glow reserved for selection, focus, running state and the primary command.
- Cascadia Mono for every readout: IDs, branches, paths, build numbers and zoom levels.
- One authored motion: an opened pull request rises into the pane.

## Colors

### Primary

**Emissive Cyan** (`accent`) is the only brand color. Spend it on selection, the primary command in a view, focus, the open-row bar, the active tab pill and running state. Accent text uses `accent-text`; selection fills use `accent-tint` and `accent-tint-2`. `accent-glow` is the light it casts: a soft halo on the primary command, the open-row bar, tab pills, a running pipeline block and the selected block. Text on a cyan fill uses the near-black `on-accent`.

### Neutral

- **The field.** `ink` is a solid neutral near-black, with no light pools or grid over it. Over the Mica backdrop the ink turns 64% opaque so the wallpaper tint comes through it.
- **Glass.** Tints step up in light: `well` (recessed: diff bodies, code, diagram frames, the pipeline canvas) → `glass` (panes, 60%) → `glass-2` and `glass-3` (raised surfaces inside panes) → `glass-head` (frosted sticky heads, near-opaque so diagrams and code don't ghost through) → `glass-float` (flyouts, menus, toasts, dialogs; near-opaque so they stay legible over anything).
- **Edges.** `edge` is the hairline around glass, the same on all four sides. `divider` separates content inside a pane. Glass is a flat tint: no white wash, inner sheen or brighter top edge.
- **Text.** Neutral whites: `text-1` for primary text, `text-2` for secondary, `text-3` for captions and meta, `text-off` for disabled.

### Status and severity

Each status pairs a foreground with a 13% tint: success mint, caution amber, critical rose. Severity keeps its own scale, set through `--sev` on `.sev-*` and `.sl-*`: critical rose, high violet, medium amber, low mint, nit neutral gray. Diff lines use `add-bg` and `del-bg`. Severity is always paired with a text label or count, never conveyed by color alone.

### Named Rules

**The One Light Rule.** Only cyan glows. If two unrelated things on screen are cyan, one of them is wrong.

**The Color Is Evidence Rule.** Hue appears only where it carries meaning: a vote, a status, a severity or a diff line. Glass, edges and text stay neutral black, gray and white.

### Light theme

Dark is the default. Light is the same frosted glass in white, with a deeper cyan.

- **The setting:** Settings › Appearance › Theme offers Dark, Light and Use Windows setting. It applies at once in every open window and isn't part of Save.
- **Where it's kept:** the desktop shell saves it in `theme.json` in the app's data folder and opens each window with `?theme=`. In a plain browser it lives in `localStorage` (`devis.theme`).
- **No flash:** `web/themeBoot.js`, a classic script in each page's head, sets `data-theme` and `data-theme-pref` on `<html>` before the stylesheet paints. `web/src/theme.ts` keeps it current, follows Windows for Use Windows setting, and fires `devis:theme-applied` when it changes.
- **The shell:** sets `nativeTheme.themeSource`, so Mica, the caption buttons and `prefers-color-scheme` follow the choice, and repaints every window's frame.
- **The palette:** a light gray field (`ink` `#ebebeb`) under white glass that gets more opaque as it rises (`glass` 62%, `glass-head` 88%, `glass-float` 95%). Edges, fills and dividers are black at a low alpha. Text is `#1b1b1b`, `#3f3f3f` and `#616161`.
- **Color on white:** the accent deepens to `#0078a8`, so white text on it and it on white both clear 4.5:1; focus is `#005f86`. Status colors deepen the same way: mint `#107c41`, amber `#8a5a00`, rose `#c42b48`. Code uses the VS Code Light+ colors.
- **Only tokens change:** every light value sits in the `:root[data-theme="light"]` block of `web/style.css`, and components read tokens, so they need no light rules. Every token needs a light value; `scripts/theme-harness.mjs` checks it.
- **`card-flat`:** a card with no stroke (a quote, a table head, a note). It's a white lift on dark and a gray wash on light, since a white card disappears on a white pane.
- **Diagrams:** Mermaid bakes its colors into each SVG, so diagrams redraw when the theme changes: Mermaid's `dark` theme on dark, `neutral` on light.
- **Fallbacks:** reduced transparency and lean mode have light versions, with opaque white tiers in place of opaque black.

## Typography

Segoe UI Variable Text sets interface text at 15/22. Segoe UI Variable Display sets titles at 22/30 and the reference page heading at 30/38. Labels (feature tabs, repository heads, compact buttons) are 14/20. Captions are 13/18 in `text-3`. Cascadia Mono sets branches, paths and code at 13 and compact readouts (IDs, counts, zoom levels) at 12.

Every font size comes from one ramp of role tokens in `web/style.css`: `--fs-display` 30, `--fs-title` 22, `--fs-heading` 19, `--fs-subhead` 16, `--fs-body` 15, `--fs-label` 14, `--fs-caption` 13, `--fs-readout` 12, `--fs-micro` 11 and `--fs-pip` 10 (the count inside a comment bubble). The shared leadings are `--lh-display`, `--lh-title`, `--lh-body` and `--lh-caption`. Fixed-height controls keep their own line height. Never write a raw pixel font size; to make the whole app larger or smaller, change the ramp.

### Hierarchy

- Queue lane heads are 15px semibold in `text-1`; repository heads are 14px semibold.
- The detail head title is 22/30 Display semibold; the ID beside it is mono.
- File heads lead with the file name in mono semibold. The directory follows in `text-3` and loses its head first, so the nearest folders stay readable.
- Queue rows keep their meta on one line: the branch drops out first, then the repository truncates, then the author.
- "General" thread labels use the interface font, because they are not paths.

### Named Rules

**The Readout Rule.** Anything a machine produced and a person compares (an ID, a branch, a build number, a duration, a zoom level) is set in Cascadia Mono with tabular figures.

## Layout

- **The field and gutters.** The title bar sits directly on the field. Below it, panes float with an 8px gutter (`gutter`) on every side and between panes.
- **Title bar (40px):** a glowing cyan brand mark and the app name, then the feature tabs (Workspace, Pipelines), and the inbox, refresh and settings on the right. The active feature tab carries a 16×3 cyan pill with a glow. In the desktop shell the native caption buttons are overlaid (`html.wco`); with the backdrop on (`html.glass`) their background is transparent so the field shows behind them.
- **PR window:** there is no Pull requests page. Workspace's Pull Requests panel lists and manages PRs, and a PR opens in one reusable window (see [The PR window](#the-pr-window)) that holds only the reading pane.
- **Reading pane:** a frosted sticky detail head (title, ID, status, severity lights, author, branch, command bar and section tabs) above a single scrolling column with 24px side padding (`pane-pad`). That column holds the Review, Description, Discussion and Files sections, and the tabs follow the scroll. With nothing open, the pane shows the scanning reticle.
- **Below 1100px** (`body.layout-stacked`), the reading pane floats over the queue as a solid sheet inset by the gutter. A back button appears in the detail head, and Esc returns to the originating row.
- **Interface size:** Ctrl+= or Ctrl++ makes the whole interface larger, Ctrl+− smaller, and Ctrl+0 resets it to 100%, which is the size everything is designed at. Every part scales together, in every window (the main window, code windows, the PR window, the To-dos window and Artifacts windows), so proportions hold. Steps run from 50% to 200%, and a toast confirms each one ("Interface 110%"). The shell takes the keys before the page sees them, sets each window's zoom, and grows the caption buttons' strip with the 40px title bar. The level is saved in the data folder (`ui-zoom.json`), so the app opens at it. Electron's own zoom roles are removed from the menu. The domain sheet reads 12.5% larger than the rest, since it's where a domain is read.
- **Pipelines:** the catalog pane (`clamp(272px, 24vw, 340px)`) and the chain pane float side by side with the same gutters. The chain pane holds a toolbar, the canvas and a 304px inspector. Below 1100px the inspector floats over the canvas as a solid sheet, only while a block or arrow is selected. Below 760px the catalog stacks above the chain pane.
- **Workspace:** three panes float side by side: Devis, the Lead (`clamp(320px, 26vw, 440px)`), Today (`clamp(300px, 28vw, 460px)`) and Domains, which takes the rest. Any pane folds to a 40px rail, and the last open pane takes what's left; one always stays open, and the choice is remembered. Below 900px the open panes stack, and folded ones lie across as 38px bars. Cards lay out by their pane's width (container queries), not the window's. See [Workspace](#workspace-devis-today-and-domains).
- **Moving Workspace panels:** a panel moves by its title bar, with no grip; the bar shows a grab cursor. Drag it to another place or column, or Alt+arrows on its header, or use the header's right-click menu. Devis moves by its name, which also opens its Move menu on a click. Drop a section (Domains, Pull Requests, Communication, Meetings, S360, My work, Note or Needs you) on another section's title and the two share that place as **tabs**: a strip of named tabs, with each tab's count, under one header, the dropped one showing. A vertical line marks where the tab lands along the strip. Drag a tab along the strip to reorder it, or away to make it a panel again; the header menu has **Add X as a tab of Y** and **Take X out of the tabs**. A group moves and folds as one, and a group of one is just a panel. Devis is never a tab. Going to a section (from Devis or a link) shows its tab. The narrow sheet lists every section on its own, and Reset layout ends every group. The layout, tabs included, is remembered.- **Coarse pointers** get 40px targets.

## Elevation & Depth

Depth is a stack of light, not a stack of grays: the ink field → floating glass panes → raised glass inside panes → frosted heads → frosted floats → dialogs over smoke. Each tier is more opaque than the one below it. Panes read as glass through their tint and edge; blur is reserved for the small chrome that sits over content.

- **Panes** are tinted, not blurred (`glass`), with the `edge` hairline and a soft drop shadow. A pane-sized blur re-blurs the field on every scroll frame and costs about half the frame rate.
- **Heads** (the detail head and other sticky heads) frost the pane's own content as it scrolls under them (`blur(24px) saturate(160%)`).
- **Floats** (flyouts, menus, the selection toolbar, toasts and the zoom cluster) use a stronger blur (`blur(32px) saturate(170%)`) and the flyout shadow.
- **Dialogs** add the deep dialog shadow and sit over a 62% ink scrim, never a blur. The scrim covers the whole window, so a blur there redraws everything under it on every frame anything changes: measured on a machine without a GPU, it held the domain sheet at 13–23 fps and about 100ms from a keypress to the screen.
- **Sheets** (the stacked reading pane below 1100px and the narrow pipeline inspector) are tall, so they are solid `#151515` with the dialog or flyout shadow instead of a blur.
- **Pipeline blocks** are near-opaque tiles (92%) on the canvas, with no blur, and a short drop shadow. A dragged block borrows the flyout shadow while it's lifted.

### Shadow Vocabulary

- **Pane** (`0 18px 44px -14px rgba(0,0,0,.6)`): every floating pane.
- **Flyout** (`0 16px 36px -8px rgba(0,0,0,.62), 0 2px 8px rgba(0,0,0,.3)`): flyouts, menus, toasts, the zoom cluster, block action pills and a dragged block.
- **Dialog** (`0 40px 80px -16px rgba(0,0,0,.72), 0 4px 24px rgba(0,0,0,.36)`): dialogs and the stacked reading sheet.
- **Glow** (`accent-glow`, 8–26px): emitted light, not elevation. Used only under the One Light Rule.

### Motion

Motion uses the decelerate curve `cubic-bezier(0,0,0,1)` at 83, 167, 250 and 333ms. Use fades and short translations; never bounce. The one authored motion is the pane rising in: an opened pull request fades up 6px over 333ms. It moves only opacity and transform, so the compositor slides the painted pane; a blur in the motion re-rasterized the whole pane every frame. The empty reticle's arc sweeps twice (6 seconds each), then rests, so an idle pane doesn't keep the compositor busy. `prefers-reduced-motion` collapses transitions and animations, stops the reticle, and keeps only slowed busy spinners so progress stays visible.

### Named Rules

**The Glass Budget Rule.** Glass (tint plus edge) belongs only to panes, heads, floats, dialogs and pipeline blocks. Blur belongs only to the detail head, floats, dialogs and the zoom cluster: never to a pane, a sheet or anything repeated (`scripts/perf-guard-harness.mjs` enforces this). Rows, cards, badges and fields inside a pane are tints, never their own glass.

**The Near-Opaque Float Rule.** Anything that opens over content (heads, flyouts, menus, dialogs) is at least 84% opaque. Menus inside the frosted detail head can't blur the content under them, so their opacity is what keeps them legible.

**The Fallback Rule.** Glass must degrade to something solid and clear. Under `prefers-reduced-transparency`, the glass tokens turn opaque, blur is off and the field is plain ink. In forced-colors mode, blur, the field and pane shadows are removed and system colors take over. Without a window backdrop, the field renders on solid ink.

**The Lean Rule.** Without GPU compositing (a virtual machine, a remote desktop) Chromium draws every frame on the CPU, so the app draws lean (`html.lean`): nothing frosts (heads and floats turn opaque instead of blurring), and dialogs and the domain sheet fade in over 83ms instead of scaling, since a scaling sheet is redrawn whole every frame. The desktop shell picks it from the window's GPU status (`?render=lean`; `ADO_PR_OPS_RENDER=lean|full` overrides it); a browser asks WebGL whether it renders in software. Measured on such a machine, every view then holds the display's full rate, the domain sheet included.

## Shapes

- Controls have 6px corners (`control`), surfaces inside panes have 10px corners (`surface`) and floating panes and dialogs have 14px corners (`pane`).
- Pills (`pill`) are reserved for chips (reviewers, projects), severity lights, counts, toggle switches and the block action pill.
- The selection and tab indicators are 3px bars with 2px ends: 16px wide under tabs, 16px tall at the left of the open row.
- The empty reticle is a 72px ring with a dashed outer ring and a sweeping cyan arc.

## Components

### Commands

- `.btn` is the standard button: a faint white tint with a hairline border and a brighter top edge. `.btn.accent` is the primary command: a cyan fill with dark text and a soft glow that strengthens on hover. The dialog confirm, send and bulk-review buttons share that style. `.btn.ghost` is subtle and `.btn.sm` is compact (28px, 13px label).
- `.icon-btn` is used in the title bar and `.detail-icon-btn` in the command bar. Their outline icons are `svg.ic`, 16px strokes on `currentColor`.
- **Copilot review** is the only filled command in the detail head.
- Every button must carry a base class (`.btn`, `.icon-btn` or `.detail-icon-btn`). A bare `<button>` falls back to the browser's gray default.

### Badges

All badges share one shape: 20px high, 6px radius, a 13px label and a tinted fill. The badge types are:
- `.st-badge` for PR status, shown only when it isn't Published;
- `.my-act` for my vote or comment;
- `.tally` for reviewer counts;
- `.rev-badge` for Copilot review state;
- `.chg` for change type;
- `.sev-badge` for severity, tinted from its `--sev` color.

### Inputs

Text fields use the `control` tint with a hairline border and a `stroke-input` bottom edge. On focus they sink into a dark well (`rgba(0, 0, 0, .62)`) and gain a 2px cyan bottom edge with a faint cyan underglow. Placeholders use `text-3`. Combo boxes share the button's tint and top edge, with a chevron.

### Navigation

The feature tabs and the section tabs share one language: plain labels in `text-2`, `text-1` when active, and a glowing 3px cyan pill or underline that slides in under the active one.

### Detail head

The detail head is frosted glass (`glass-head`) that stays pinned while the pane scrolls under it. It shows:
- the title, then the ID, status, severity lights, author and branch → target. The author is a 20px persona avatar with the name and when the PR was opened; hovering shows the exact date;
- the command bar, made up of Decision, Lifecycle, Copilot review, Refresh, Open in ADO and the comments drawer;
- the section tabs, with a glowing cyan underline that follows the scroll.

Severity lights are 8px colored orbs in tinted pills; each opens a flyout listing that severity's findings.

### Reviewer strip

Each reviewer is a persona chip: an accent-tinted 24px avatar with initials, plus a 13px presence badge whose color is the vote. "Required" is set off by a divider. My own action leads the strip.

### Review, threads and files

- The Copilot review is a collapsible card containing the semantic story, the findings and a staged-comment hint. While the review is queued or running, its head has **Stop**; a stopped review reads "Review stopped".
- Diagrams in the review render in a fixed-height recessed frame (`.mmd-viewport`), sized once from the fitted diagram. Drag to pan, and use Ctrl+scroll, the − / + buttons or the keys `+`, `-` and `0` to zoom inside the frame. The frame never resizes, and Fit re-centres the diagram. A plain scroll still scrolls the page.
- Staged AI comments render inline in the diff as cyan-edged cards with Post, Elaborate and Dismiss actions.
- **Elaborate and Ask Copilot are chats** (`ask.ts`, `askChatModel.ts`). Elaborate on a staged comment, or Ask Copilot about a code selection, opens a dialog with the comment or code on top, the questions and answers under it, and a box at the bottom: Enter or Ctrl+Enter sends, Shift+Enter adds a line. A question asked while one is out waits its turn, and a failed one offers **Ask again**.
  - Each comment or selection keeps its thread while Devis is open (up to 30 threads), so closing the dialog loses nothing: an answer still out lands in the thread, and reopening shows it along with what you'd typed. **New chat** starts the thread over and throws away any answer still out.
  - Elaborate starts with the reviewer's model, effort, context and tools when the reviewer session is available. Each finding gets its own fork: its questions and model changes never enter the reviewer chat or another finding. The fork disconnects after each reply and is retired on reset, eviction or expiry. A resumed fork already holds its exchanges; a replacement gets recent exchanges in its prompt. Without a reviewer, and for Ask Copilot about a code selection, a fresh session answers each turn with the thread's settings and recent exchanges.
- **Review & post:** Post opens a dialog with the Copilot review and the comment to post, ready to edit. Copilot writes those comments in your own voice when you have the `in-my-language` skill (in `~/.copilot/skills`, `~/.agents/skills` or `~/.claude/skills`): the app reads the skill and its linked reference files and puts them in the review prompt and in Rephrase, so it works whether or not the session loads skills. Without the skill, comments are plain, natural English. Reviews written before you added the skill keep their wording until you rephrase them.
- **Rephrase** opens a "How should it change?" box under the comment (optional: "shorter", "softer", "mention the rollout"). Enter or its Rephrase button rewrites the comment with that ask; Shift+Enter adds a line; Escape or × closes just the box. While the box is open, the bar's Rephrase button hides, so there's one at a time. On success the box closes and empties, and the label adds "in your voice" when the skill was used; on failure it stays as typed, so trying again is one click, and you can still edit and post by hand.
- Threads collapse from a location header that carries a status badge.
- **Commits in Changed files** (`commitPicker.ts`), like the Azure DevOps Files tab. A full-width dropdown under the section title shows **All changes** (the whole branch, the default) or one commit's own changes. Its list has a search box (message, author, commit id or number), then All changes, then the PR's commits newest first, numbered oldest = 1, each with its first line, author, age and short id. Previous and Next step through All changes and the commits in order. Under the dropdown, a picked commit shows its whole message, author, time, a copyable id and a link to it in Azure DevOps.
  - A commit's files diff against its first parent (`/api/pr-commits`, `/api/pr-commit`), and the section count follows the pick. A commit's diff is read-only: comments and Copilot findings anchor to the whole PR, so they show only in All changes, and the selection toolbar offers Ask Copilot without Comment. Jumping to a finding or a thread switches back to All changes first.
  - A refresh keeps the picked commit. A commit's changes never change, so they are cached for the session, including an answer that arrives after you moved on; a later answer never paints over the commit you picked.
- Notification previews are flattened to plain text with `plainSnippet`, so raw ADO HTML never shows.

### Flyouts, dialogs and toasts

- Menus, the inbox, the comments drawer, severity flyouts, the commit picker's list and the selection toolbar are frosted floats: `glass-float`, 10px radius, the hairline edge and the flyout shadow, with a fade and a short slide.
- Dialogs are 14px frosted floats centered over smoke, with the hairline edge and the dialog shadow. They focus their first field. Esc closes the topmost layer and returns focus to the invoker.
- Toasts are frosted floats bottom-center with a glowing status dot.

### Empty state: the scanning reticle

With no pull request open, the reading pane shows a 72px cyan-lit ring around the pull request icon, a dashed outer ring and a cyan arc that sweeps once every 6 seconds, above a 22/30 title and one line of help. It reads as the console idling, waiting for a target.

### Pipeline chain (signature component)

The Pipelines feature chains Azure DevOps build pipelines on a canvas. Each block is one pipeline, and an arrow means "start this one after that one succeeds".

#### Catalog and chain pane

- **Catalog pane:** search, an optional project scope, notes for errors and unscoped orgs, then pipelines grouped by project. Each row shows a status dot for the latest build, the name, the folder path, an "In chain" tag, and a + button. Drag a row onto the canvas, or press +.
- **Chain pane:** a toolbar with the chain picker, New, the inline-editable chain name and the autosave state. On the right are the run chip, Run chain or Stop, and Delete. Below it sit the canvas and the inspector, which is a darker recess of the pane.
- **Domain chains:** chains that belong to a Workspace domain are listed apart in the picker, under "Domain chains". Opening one adds a banner row to the toolbar: whose validation it is, **Open the domain** (the domain's Validation tab), and **Save as reusable** (a copy of your own, with blocks that follow a PR or the runner set back to the default branch). When the chain has more than one recent run, a **Showing** picker (with how many are running) switches the run on screen; a run started elsewhere, by a worker or from the domain, shows live unless you're watching another, and is announced. In the inspector, a domain chain's block has **Builds**: a branch you type, one of the domain's PRs to follow ("PR 8's branch"), or whoever runs it (a worker's branch, or the PR it runs for). Deleting a domain chain says which domain it belongs to; the domain keeps its other chains.

#### Canvas

- The canvas is a recessed `well` with a faint white dot grid, plus faint major lines every five grid steps. The grid pans and scales with the blocks, and it is functional: blocks snap to 8px.
- The zoom cluster is a frosted float at the bottom left: −, the level in mono (click to reset to 100%), +, Fit and Tidy. Tidy lays blocks out in stages from left to right. Drag empty space or scroll to pan; Ctrl+scroll zooms at the pointer.
- The empty state is a dashed 56px mark with a title and one line of help. It lights up cyan while a catalog row is dragged over the canvas.

#### Blocks

- A block is a 248×88 glass tile with a 10px radius and a hairline edge. It shows the pipeline name (15/20 semibold), the project, the branch in mono, a settings glyph with the number of parameters it changes (only when it changes any) and, during a run, a status.
- Tone lives in the border: running is cyan with a cyan underglow, succeeded is mint, partially succeeded is amber, failed is rose, and skipped or cancelled sink to a darker tile with dimmed text. A block that is waiting in a run has a dashed border.
- A running block shows a 2px glowing indeterminate bar on its bottom edge. Never use a colored side stripe.
- The output port (a 14px ring on the right edge) appears on hover, focus or selection, and glows on hover. Drag from it onto another block to connect. A valid target turns cyan; a target that would create a cycle or a duplicate arrow turns rose.
- Selection is a cyan border, a 1px cyan ring and a soft cyan halo.

#### Arrows

- Arrows are 1.5px `text-3` curves from the source's right edge to the target's left edge, with a 16px invisible hit area.
- States: hover is `text-1`, selected is cyan at 2.5px, a running downstream path is a cyan dash that flows, done is mint, and skipped is a dimmed 4/4 dash.
- A selected arrow shows a round remove button at its midpoint, a frosted float that keeps its size at every zoom level.

#### Inspector

- With nothing selected, it shows how to build a chain or, once blocks exist, the **run order**: numbered stages on a rail. Each stage lists blocks that start together. It also shows the last run, with its status, duration, per-tone counts and any error.
- With a block selected, it shows the name and project, an Open in Azure DevOps link, the block's action (Run from here, or Stop pipeline while it runs) with a one-line hint, the block's run status, the branch override (blank means the pipeline's default branch), Repositories, Parameters, Consumes, the "Runs after" and "Starts next" chips with an add menu, a facts list, and Remove from chain.
- Parameters and Repositories are read from the YAML on the branch the block builds: its Branch, or the source branch of the PR it follows. While that PR is still being read, they wait instead of reading the default branch.
- **Repositories** lists the other repositories the pipeline's YAML pulls in (`resources.repositories`, like a OneBranch templates repo). Each shows its alias, the repository and project, and a branch field whose placeholder is the ref the YAML names. A blank field keeps that ref; a branch makes the block build against it. The count beside the heading reads like the Parameters count. A branch set for an alias the YAML no longer has is listed to remove, and the block fails to queue until it's removed. Classic pipelines have none. The block's own repository is always its Branch, never a row here. Blocks with repository branches show a folder count on the canvas, and Run chain lists how many each sets.
- **A YAML that only compiles with a repository branch** (a template that exists only on another repository's branch): the portal's reader can't take repository branches, so for a block with them, a YAML that reads as broken is compiled again through Azure DevOps' Preview API with its branches and parameters. The list then says it was read with them, and a row it overrode shows "The YAML's ref" as its placeholder, since the compile only reports the override. Parameters can't be listed from a compile, and says so. Changing a branch reads the YAML again; the last list stays up under "Reading it again with these branches…" until the new read lands, and a later read always wins over an earlier one.
- **When nothing can be listed** (the YAML doesn't compile, even with the block's branches, or can't be read), Repositories shows why, "Doesn't compile" beside the heading, the branches set (each removable), and **Set by alias…**, or **Edit repository branches…** once some are set. The same button sits under a readable list too. It opens the Repository branches dialog.
- **The Repository branches dialog** is shared with a domain's Validation tab. It reads the YAML with the block's branches and lists its repositories as fields, as above. When it can't, you name each repository by its alias in the YAML, spelled as it is there, with a branch, in rows you add and remove (up to 20); **Reload** reads again with what's typed, so a YAML that needed one of them can then be listed. Save checks the rows first (an alias, not `self`, none twice) and focuses the wrong one, and a branch for a repository the pipeline doesn't use must be removed first, unless the YAML was read from another branch than runs use (a followed PR whose branch isn't known there). Enter in a field saves; nothing changed just closes. In Pipelines, Save edits the chain like any inspector change and says so to screen readers; if the block's branches changed while the dialog was open, it refuses and asks you to reopen it.
- With an arrow selected, it says what the arrow means and offers Remove.

#### Running

- Run chain opens a confirmation dialog that lists every stage, block and branch, plus how many parameters and repository branches each block changes. Blocks with parameters or repository branches to fix are named in the note list. Nothing is queued without it.
- The runner lives in the desktop app's main process and is deterministic, not an AI agent. Blocks with no incoming arrows start first. A block starts when **all** of its upstream blocks have succeeded or partially succeeded. If any upstream block fails or is cancelled, everything downstream is skipped. Builds are polled every 10 seconds.
- While a chain runs, it stays editable: add blocks, draw or remove arrows, move blocks, and change branches and parameters. Edits autosave and the runner applies them on its next tick. A new block joins the run only when it comes after a block that is still waiting or running; an edit never starts anything by itself, so a waiting block that an edit makes ready leaves the run instead. A block reads its branch, repository branches and parameters when it queues, so a block that already queued or finished notes that changes apply the next time it runs. It reads its YAML the way the inspector does, compiling it with its repository branches when it only compiles with them; when it doesn't compile even then, the block fails with Azure DevOps' reason instead of queueing. Removing a running block, or an arrow out of one, is refused with "Stop it before removing it", and undo, redo and Remove follow the same rule. Stop cancels the running builds and skips the rest.
- Chains advance while the background service runs, and a running chain keeps it running after the window closes. If the service stops, the runner resumes polling the builds it already queued on its next start; a block caught mid-queue is marked as interrupted, so it is never queued twice.
- Chains autosave 600ms after each edit. The toolbar shows Saving…, Saved or an error with Retry.

#### Per-block actions

- The selected block carries one floating pill, pinned 6px above its top-right corner and kept the same size at every zoom: **Run from here** (cyan fill with a glow, play icon) or, while that block's build is queued or running, **Stop** (frosted float, rose stop icon). The inspector repeats the same action as a full-width button with a hint. The pill hides while an arrow is being dragged.
- **Run from here** opens a confirmation listing the block and every block after it, by stage. On an idle chain it starts a new run of just that scope; blocks before it don't run and aren't waited for. While the chain runs, it joins that run instead, because a chain has at most one live run.
- **Fan-in:** a block with several incoming arrows waits for every upstream block that is part of the run and starts once. The confirmation names these extra waits, and names any block that will be skipped because an upstream block in the run didn't pass. Both appear in a caution-tinted note list.
- A triggered block shows "Started from here" in the inspector, because it doesn't wait for its own upstream blocks. While a run is live, blocks outside it fade to 45% until hovered or selected and keep showing their last result; the inspector says "Not part of this run".
- **Stop** opens a danger confirmation that names the build and lists the waiting blocks it will skip. Other branches keep running. The block reads "Stopping…" until Azure DevOps confirms the cancellation.
- The runner refuses Run from here, with a stated reason, when the block is already running or waiting in the run, when a block after it is running, or while the chain is stopping. In those cases the pill is hidden and the inspector button is disabled, with the reason as its hint.
- Both commands go through the runner: the view only queues them, so they never race a status update.

#### Run state per block

- A chain has one live run at a time, and Run from here makes a run of just that block and what follows it. So a block's status never comes from "the latest run" alone: each block shows its state in the newest run if that run has it, otherwise **what it last did in an earlier run**. Running the release alone leaves the build blocks showing their Succeeded status, build number and finish time.
- The inspector labels the source: "This run" for a block in the live run, otherwise "Last run" with how long ago it finished and ", in an earlier run" when that wasn't the newest run. A block that didn't run in a live run says "Not part of this run. Run from here adds it to this run." and is dimmed on the canvas, with the same words in its accessible name.
- The newest run's outcome wins, so a block skipped because an upstream block failed reads as Skipped. A block that only waited, or was skipped, never hides an earlier real result. A live run's Waiting shows while it waits.
- A result belongs to the block and the pipeline it ran: organization, project and pipeline id. Changing a block's branch or arrows keeps its result. Pointing the block at another pipeline drops the old result, and pointing it back brings it back while that run is still kept. Results are per chain, and the Pipelines view forgets them when another chain opens.
- History is kept per chain: the newest 20 finished runs, plus any older run that holds a current block's last result or last passed build. A busy block can't push out the result or the pinned build of a block that ran less recently. A block that was removed or given another pipeline no longer keeps a run alive. The runner is the only writer of run state, and the view reads results from `/api/pipeline-chain-results`.

#### Parameters

- **Parameters** is a disclosure in the inspector. Its summary carries a count badge: neutral for the total, cyan for "N of M changed", and rose for "N to fix". The open state persists across selections.
- The fields are read from the pipeline's YAML on the block's branch, through the same provider Azure DevOps uses for its Run pipeline panel. A list of values renders as a combo box, a boolean as a toggle switch, an object as a mono text area, and anything else as a mono text field.
- Only changed values are stored and sent; the rest use their defaults. A changed field shows a cyan dot before its label, a Reset link and its default. An invalid value turns the dot and the field's bottom edge rose, with the problem written under the field.
- Values for parameters the YAML no longer declares are listed with Remove buttons, because the run would fail to queue. Classic pipelines show that they take no runtime parameters and offer Clear parameters if any are set. YAML problems appear as caution notes, and Reload reads the YAML again.

#### Consumes

- When a block's YAML declares `resources.pipelines`, **Consumes** lists each alias. If an earlier block in the chain builds that pipeline, the alias is linked: when that block passes earlier in the same run, the runner pins the resource to that exact build instead of the pipeline's latest. The nearest such block wins. Two at the same distance are a tie: the block fails rather than guess, so the inspector shows the tie in a caution note.
- When the earlier block didn't build in the same run (Run from here on the consumer, or a later run), the runner pins that block's last passed build from an earlier run of this chain, on the block's current pipeline and branch. A build from the same run always beats one from an earlier run. The linked alias names that build with a link and its age, or says Azure DevOps uses its default build because this app hasn't built it on that branch yet. Only the chain's kept runs count (see Run state per block).
- An alias that nothing in the chain builds says so, and Azure DevOps picks its default build.
- After a run, the block's run status lists each pinned build ("`alias` uses build 1.0.123 from Build"), with ", built in an earlier run" when it came from one, and how many parameters it queued with.

#### Pipelines accessibility

- Blocks are focusable buttons. Enter selects a block, arrow keys nudge it (Shift for 4× steps), Delete removes the selected block or arrow, and Esc clears the selection. On empty canvas, arrow keys pan.
- Ctrl+F focuses the catalog search, Ctrl+S saves now, and Ctrl+Z / Ctrl+Y undo and redo.
- Status is always written out in the block, the run chip and the inspector, never conveyed by tone alone.
- A visually hidden live region announces run progress.
- Reduced motion freezes the flowing arrows and the running bar; the bar stays as a static full-width line.

### Workspace: Devis, Today and Domains

The Workspace is the daily home, and its tab comes first. Its main parts are:

- **Devis** is the Lead, one persistent Copilot session that watches the Workspace and keeps its history, so you can ask it what happened instead of reading logs.
- **Today** is your day: Today so far, what needs you, your own to-dos and a quick note. What needs you has a panel of its own, or shows in Devis's chat instead; see [Where what needs you shows](#where-what-needs-you-shows).
- **Domains** is the board: your domains with the Copilot workers running on them.
- **Pull Requests** is your own PRs and the PRs you can review. See [Pull Requests](#pull-requests).

#### Model

- **Domain:** one ADO work item (User Story, Task, Bug…), or a custom domain with none. A work item domain shows its type, state and parent, read from ADO; Refresh reads them again. The same work item can only be in Domains once. A domain has a **description** (yours, or the work item's own) and its own **folder**. See [Domain folders and the codebase](#domain-folders-and-the-codebase). Domains were called tasks before; see [Renamed from Tasks](#renamed-from-tasks).
- **Worker:** one Copilot session hosted by a domain, with your own Copilot setup and skills. It works in its own folder inside the domain's folder, with a git worktree of each repository it needs. A domain hosts any number of workers. Domains made before domain folders keep running their workers in a folder you choose.
- **Artifacts:** each domain has a folder of files that you and its workers share, under the Workspace's folder (`jarvis` in the data folder) at `domains/<id>/artifacts`. **note.md** is the common note: workers read it before they start and add dated, signed entries with their `domain_artifacts` tool, only for what others need (decisions, findings, open questions), never progress. **recap.md** is written when the domain ends. Anyone can add more notes, like `design.md`. Every file in the folder shows, whatever it is (subfolders don't); new files made in Devis are text (`.md`, `.markdown`, `.txt`, `.json`, `.yaml`, `.yml`, `.csv`, `.log` or `.mmd`), and a domain holds at most 50 files. There is no separate daily note: the Workspace is the dashboard, and your own notes live in the quick note.
- **Status update:** one short, signed, timestamped line about where a domain stands. A domain's updates build up its timeline for the day.
- **Service:** the ADO org and project, used only as a filter in Domains. Custom domains can pick one or none.
- **To-dos and the quick note:** yours, not any domain's or day's. They last until you change them. A to-do can hold subtasks, a due date and (at the top level) a priority, and can start a domain. See [To-dos and the quick note](#to-dos-and-the-quick-note).
- **History:** domains created, done, reopened and removed, recaps, PRs linked and unlinked, validation chains added, proposed, accepted, dismissed and run, status updates, workers started, asking, answered, approved, finished, failed or stopped, and PRs you approved from the app. The Lead and the History dialog read it.

#### Renamed from Tasks

Domains were called tasks, in the app and in its code. What was saved under the old names moves over on the first start of a build with the new ones (`src/domain-migration.mts`), and is left alone after that:

- **The database:** before anything else, a copy of it goes to `reviews.pre-domains.db` beside it (once). Then, in the start-up transaction, tables, columns and indexes named for tasks are renamed (`jarvis_tasks` → `jarvis_domains`, `task_id` → `domain_id`, `idx_jarvis_status_task` → `idx_jarvis_status_domain`), History's `task.*` kinds become `domain.*`, and the `taskId`/`taskTitle` keys in History's refs and to-dos' sources become `domainId`/`domainTitle`. A PR review job's `task_prompt` is a review task, not a domain, and stays. A table whose new name is already there is left as it is.
- **Files:** the Artifacts folders move from `jarvis/tasks` to `jarvis/domains`, and `jarvis/tasks` becomes a link to it so paths in older chats still open; when the move fails (a file held open) the old folder is used and the move tried again next start. Settings' `taskRoot` is read as `domainRoot`, and the ships' `taskId`/`undoTaskId` as `domainId`/`undoDomainId`.
- **This browser:** a saved layout, fold or split naming `tasks` (the section) or an old `adoPrOps.task…` key reads as the domain one (`web/src/renamedStorage.ts`, `renamedSection`).
- **Workers' tools:** `task_status`, `task_artifacts` and the rest are `domain_status`, `domain_artifacts` and so on. To-dos and the ADO work item type Task keep their names.

An older build started on a renamed database finds none of its tables; put `reviews.pre-domains.db` back to go back to it.

#### Domain folders and the codebase

Every new domain gets a place on disk, and every worker gets its own copy of the code it needs, so workers never step on each other or on your own checkouts.

- **The codebase:** Settings › Workspace › Codebase. Pick an organization and a project, read live from Azure DevOps, then check its repositories and **Add to codebase**. On Save the app clones each new one once, with no checkout, into `jarvis\codebase\<org>\<project>\<repo>` under the app's data folder, using your `az` login. Each repository shows Cloned, Cloning…, Not cloned yet or Clone failed (hover for why). A clone cut short is retried on the next start. Removing a repository leaves its clone on disk.
- **Domain folders:** Settings › Workspace › Domain folders is the folder new domains go in. The New domain form has a **Description** and a **Folder** prefilled from Settings, and shows the folder it will make. The domain's folder is named after its title in lowercase with dashes for spaces (`Some work needed` → `some-work-needed`), without characters a folder or branch can't hold, and numbered when the name is taken (`some-work-needed-2`). A work item domain fills the description from the work item (description, repro steps, acceptance criteria) as you type its number; you can edit it.
- **Finding the work item:** the New domain form's work item field is a search box over the projects in Settings > Organizations & projects, and nothing else; with none, it says so and points there. Empty, it lists your open work items, the most recently changed first ("Assigned to you"). As you type words it lists the best matches (Azure DevOps Work Item Search, since a WIQL title search is too slow on a project like One), the last word matching as a prefix. Finished items (Closed, Done, Removed, Resolved, Completed, Cut) are left out of both lists; a typed number or link still finds any item, finished or not, in any project. Each row shows the title over its type, number, state and project (and org, when you have several), with the typed words marked. It is an ARIA combobox: Down opens it and moves, Up moves, Enter picks, Escape closes just the list (a second Escape closes the form), Tab leaves; the list sits inside the form and flips above the field when there's no room below. Picking a row sets the org, fills in its number (its link when the form can't name its org) and reads its description like a typed number. While a search is in flight the old rows dim and can't be picked; a newer keystroke cancels an older search, and an older answer never replaces a newer one. When one org fails, the others' items still show, with a note naming it. Each lookup gives up after 15 seconds.
- **The first worker:** **Add domain** makes the folder and starts a worker in `<domain>\<worker>` at once. A worker is named for its domain: the domain folder's name, then `worker-` and its number in the order the domain started them (`aks-rbac-worker-1`, `aks-rbac-worker-2`). A removed worker's number isn't used again, and one that failed to start gives its number back. The domain part is cut to 30 characters, at a dash where it can, because it's in every worktree's path twice (`investigate-deployment-failures-in-westus2` → `investigate-deployment-worker-1`). A domain without a folder uses its title the same way. Workers named before this (atlas, birch…) keep their names. Its first turn:
  1. It lists the codebase with its `domain_workspace` tool and, from the title and description, proposes the repositories the work needs.
  2. You confirm: a card in its chat (and under Needs you, or in Devis's chat) lists every repository with its picks checked. **Make worktrees** gives it the checked ones; **None** gives it none.
  3. The app, not the agent, fetches each clone and adds a worktree at `<domain>\<worker>\<repo>` on a new branch `<you>/<domain>/<worker>` off origin's default branch, with no upstream, so a plain push can't land on the default branch. `<you>` is your alias from your Azure DevOps account. A branch name already taken, here or on origin, gets a number.
  4. Before it changes anything, it states the goal, scope and what done means and asks you to confirm or correct them, with any questions the description leaves open. Then it starts.
- **More workers:** **+** on the domain starts another worker the same way, beside the first, with optional instructions. It can propose again later to add repositories.
- **A worker starting a worker:** when you explicitly ask a worker for another one, it starts it with its `domain_start_worker` tool: on its own domain, never another, and the same way as **+** (its own folder, repositories or Devis worktree, and the goal confirmed with you first). On an older domain it works in the asking worker's folder. Its first message says which worker passed on your instructions, and History records who started it. The brief and the tool say to use it only when you ask, never to split up work on its own. A done domain refuses it, and a recap or a PR feedback review can't use it.
- **Where it shows:** the Details tab shows the description, the domain's folder and each worker's worktrees and branches. Each panel of the domain sheet's left side opens under a title bar naming it (Details, Pull requests, Validation, Artifacts); narrow, the named tabs do that job. The worker's brief carries the description, its folder and its worktrees, and its skills come from each repository first.
- **Open in an IDE:** **Open in** opens a small panel beside the button, with the official VS Code and VS Code Insiders icons. The choices have tooltips and screen-reader labels, but no visible text. The panel stays open through polling and launches; click **Open in** again, click outside or press Escape to close it. Both choices open that worker's folder, containing its repository worktrees, in a new IDE window. They also work during a turn and don't stop or detach the worker. Older domains open the worker's chosen folder. A missing folder, IDE or failed launch shows an error. On Windows, the app looks in standard user and system installations and on PATH; restart the app after changing PATH.
- **The Lead:** `devis_create_domain` takes a description and uses the Settings folder; without one set, the domain has no folder and no worker starts. `devis_start_worker` needs no folder for a domain that has its own.

#### A worker's changes

**View changes**, beside **Open in** in a worker's chat, opens what that worker changed in a window of its own. The domain sheet keeps its panes as they are, and the code gets the full width. It doesn't edit files: edits happen in the IDE, or you [ask the worker](#asking-the-worker).

- **The window:** one per worker. Opening it again brings it forward. A new one opens where the last one closed, at the same size, and maximized if that one was; with another code window already there, it steps 28px down and right. It can't go below 480 × 360. The title names the worker and the domain. Closing the main window closes every code window. A worker on an older domain, with no folder of its own, has the button disabled and says why.
- **Compare:** three choices in the toolbar.
  - **Since branching:** from where the worker's branch left its base to the files on disk, with uncommitted and untracked files. The default.
  - **Uncommitted:** from its last commit to the files on disk, with untracked files.
  - **Last commit:** from the commit before it to its last commit. Before the worker commits anything, it says so.
- **The tree:** every repository in the worker's folder, each with its branch, what it branched from, and its file count and +/− totals. Files sit under their folders, with a one-letter status (A, M, D, R, U, T) and their own +/−. A repository that fails (not a git repository, a base it can't find) shows the error and Retry, and the rest still load. Past 2,000 files a repository shows the first 2,000 and says how many it left out.
- **The diff:** the picked file's unified diff, with the same table as a PR's files. Binary files, files over 2 MB and sides over 6,000 lines say so instead, with **Open in**. The toolbar has the same IDE panel at every width. Prev and Next (or Alt+↑ and Alt+↓) step through the files. The comparison, repository and file are kept in the window's address, so a reload, or the service coming back on a new port, opens the same file.
- **Keeping up:** the window reads the list every 10 seconds while the worker is working and every 30 when it's idle, once more just after a turn ends, and on focus. F5 or Ctrl+R reads it now. The toolbar says when it last read ("Updated just now"). A read that fails keeps what's shown, dimmed, and retries, from 3 seconds up to 15. A removed worker leaves the window open, saying so, with **Close window**.
- **The splitter:** drag the line between the tree and the diff, or focus it and use the arrow keys (Shift for bigger steps, Home and End). The tree is 200px to half the window, 300px by default, and double-click resets it. The width is kept for the next window.
- **Narrow windows:** under 900px the tree becomes a file picker over the diff, with Prev, Next and a filter box, and the comparison becomes a dropdown. Under 600px the "Updated" time goes and the worker's state shows only as its dot, with the state in the tooltip and for screen readers.

#### Asking the worker

In the code window you collect questions and change requests about what the worker changed, then send them all as one message. The worker gets the whole picture in one turn, instead of one interruption per question.

- **Picking lines:** click a line number, then Shift+click or drag to extend. On touch, tap a second line to extend, and tap a selected line to clear. Selecting code text with the mouse works too. An **Ask atlas** pill sits by the selection.
- **Picking files:** Ctrl+click files in the tree to pick several (the open file comes along, as in VS Code), or Shift+click for a range. Each file's header also has **Ask atlas** for the whole file.
- **The menu:** right-click lines or picked files for **Ask atlas about L12–14…** or **Ask atlas about 3 files…**, plus copying the lines or paths.
- **The ask box:** a small box by the selection that names what it's about. Enter adds the ask to the queue, Shift+Enter starts a new line and Escape cancels.
- **The queue:** **Queue** in the toolbar shows the count and opens the queue beside the diff. Each ask is numbered and shows its lines (an excerpt of up to 12) or its files; click it to jump there, or edit or remove it. Lines with a queued ask are marked in the gutter, and files with one get a dot in the tree. **Preview message** shows exactly what the worker gets. The queue is kept per worker, so closing the window doesn't lose it.
- **Send all:** sends every ask as one message. If the worker is in a turn, it waits for that turn to end. The asks move to **Sent** with their status: waiting for atlas to finish its turn, atlas is on it, Answered, or "Couldn't confirm atlas got this" with **Put back in queue**. When the reply answers the asks by number, each answer shows under its ask, with the full reply below. **Open in worker chat** brings the main window to that worker's chat, and **Dismiss** clears a finished batch.
- **Narrow windows:** under 900px the queue is a bottom sheet. While it's closed with asks in it, a bar at the bottom shows the count and opens it.

#### Today

Covers every service; the service filter belongs to Domains.

- **Today so far:** see [below](#today-so-far).
- **Needs you:** a worker is asking a question, waiting for an approval, or failed; or a domain's validation needs you (a proposal to review, or a run that failed and you haven't looked at). One compact item per ask, longest wait first: the domain's title, who asks (the worker, or who proposed the chain), how long it has waited, and the ask itself, answerable right there (the choices and answer box, Allow, Allow all and Deny, the repositories to confirm, Review the proposal, See what failed, or Open the chat for a failed worker). The domain's title opens the domain. A worker's open request is listed even after its domain is marked done, so an approval is never hidden. With Today folded, Needs you moves to the top of Domains, so it's never out of sight. This is the panel, the default; set to Devis's chat, these show there instead (see [Where what needs you shows](#where-what-needs-you-shows)).
- **→ To-do:** every Needs you item has a **To-do** button. It takes the ask on: the item leaves Needs you at once (and the "N need you" count with it), and a to-do takes its place in To-dos, worded from the ask ("Answer api: Which region?", "Allow or deny api: Run npm test", "Confirm api's repositories", "See why ui's turn failed", "Review the validation chain api proposed", "Look at the failed validation run", "Review PR 17701581: Add ARM staging (Dana asked)", "Confirm the canary date (Dana Lee in Teams)", "Approve the plan (Ann Lu by email)"). A toast offers **Undo** for six seconds (longer while the pointer is on it), which puts the ask back. The keyboard moves to the next item's To-do, or to the new to-do. The domain's card keeps its warning, since the ask is still open; its label and jump go to the to-do instead.
- **From Teams:** a pull request someone asked you to review in Teams is a Needs you item too (see [Teams: PR review asks](#teams-pr-review-asks)). Its head is the PR's title (two lines at most) with To-do and ✕ (Dismiss); under it, who asked, where ("in a 1:1 chat", "in Release crew") and when, what they wrote, up to two more people who asked about the same PR, and the Copilot review the app started of it, or why it couldn't. **Review PR** opens it in [the PR window](#the-pr-window), even a PR not in your list; **Open in Teams** opens the message in the Teams app (the browser when Teams isn't installed). Dismiss takes it out at once. With [To-dos for asked PRs](#teams-pr-review-asks) on, the scan makes the ask a to-do once Azure DevOps filled it in, so it leaves Needs you for To-dos.
- **From chats and email:** a Teams chat or email thread whose summary says someone waits on you (see [Communication](#communication)) is a Needs you item too: one per conversation, from its latest day that says so, this week. Its head is the conversation (the email's subject, a group's topic, "Chat with Dana Lee" for a 1:1) with To-do and ✕ (Dismiss); under it, who, where ("in a 1:1 chat", "in Release crew", "by email", "by email (cc)", "by email to a list") and when, and what they need. The head opens it in the Communication tab, opened and in view; **Open in Teams** or **Open in Outlook** opens the chat or the email. It leaves by itself once you write back (the next summary clears it). Dismiss says nobody waits: the conversation stops waiting on you that day and before, in Communication too, until someone asks again. A chat with an open PR review ask from Teams leaves its review line to that ask, which opens the PR.
- **From S360:** an S360 action item of yours that's new, or approaching or past its SLA (see [S360](#s360)). Its head is the item's title, which opens it in the S360 drawer, with To-do and ✕ (Dismiss); under it, its SLA, when it's due, its service and how it's yours, with **Open in S360**. Dismiss takes it out until it gets worse.
- **Narrow windows:** where the panels become a sheet over Devis, a one-line banner over the chat says how many need you and opens the sheet on Needs you.
- **To-dos** and the **Quick note:** see [To-dos and the quick note](#to-dos-and-the-quick-note).
- The head shows the date, how many need you, and how many to-dos are open.

#### Where what needs you shows

Settings › Workspace › **What needs you** picks one of two places, and Save applies it. Coming back to the Workspace switches it over.

- **Needs you panel** (the default): the panel described under [Today](#today). Devis's chat holds only your conversation, and Devis's brief says what waits on you is under Needs you.
- **Devis's chat:** each ask is a notice in Devis's chat, with **Ask Devis** (see [below](#needs-you-in-deviss-chat)). There's no Needs you panel.
- **Layout:** switching to the panel puts Needs you back above To-dos, wherever To-dos is, or at the top of the first column. Switching to the chat drops it, and its column too if that was all the column held. The default layout puts Needs you, To-dos and the Note on the left, or just To-dos and the Note with the chat.
- **Devis's brief:** it follows the setting. With the chat, it's told about the notices and that a message starting `[Needs you: …]` is about one; with the panel, it isn't. Devis picks up a change with your next message. A worker's `domain_validation` proposal says where its proposal shows, and Settings' Teams wording follows it too.
- **Either way:** the same asks, the same answers, To-do and Dismiss, and the same to-dos made from them. A domain card's warning goes to the ask, in the panel or the chat.

#### Needs you, in Devis's chat

With Settings › Workspace › What needs you set to **Devis's chat**, everything waiting on you shows in Devis's chat as Devis's own messages, called notices, rather than in a panel of its own. It covers every service.

- **What shows:** a worker asking a question, waiting for an approval (a shell command or file edit, the repositories to confirm, a change to ship), or failed; a domain's validation (a proposal to review, or a run that failed and you haven't looked at); a worker's plan for a PR's review comments or failed builds, or one that went wrong; a pull request someone asked you to review in Teams; a Teams chat or email thread whose summary says someone waits on you; and an S360 action item that's new, or approaching or past its SLA ("The S360 item *Rotate the storage keys* is **out of SLA**.", see [S360](#s360)). A worker's open request shows even after its domain is marked done, so an approval is never hidden.
- **Written by the app, not by Devis:** the page writes them from Today's data (`needsChat.ts`). They never go through the Lead's session, so they cost no turn and Devis doesn't see them. The **Needs you** tag on each says so when you point at it.
- **Where:** among Devis's messages at the time the ask came in (a message's time comes from the session's events). A new one lands at the bottom; while you're scrolled up, the jump button marks it. With no conversation yet, the welcome card stays over them.
- **A notice:** "Devis · Needs you · 2:14 PM", then a line saying who needs you for what ("Nova has a question on *Pull Requests panel*.", "Dana Lee asked you to review *Add retry* (PR 14231) in a 1:1 chat.", "Alex Kim is waiting on you by email about *Q3 capacity review*."). Under an amber rule comes the ask itself, answerable right there: the choices and answer box; Allow, Allow all and Deny; the repositories to confirm; the ship card; Review the proposal, Review the plan, See what failed or Open the chat; Review PR and Open in Teams; Open in Teams or Outlook and Show in Communication; Open in S360 and Show in S360. Last come **Open the domain** (for a worker's request), **To-do**, **Ask Devis** and, for Teams and email, **Dismiss**.
- **Receipts:** a handled ask shrinks to one line where it was, saying what became of it and when: "You answered Nova: “Its own column”", "You allowed api's request", "Moved your chat with Priya Shah to your to-dos", "Dismissed the email “Q3 review”", or "Sage's failed turn doesn't need you anymore" when it went some other way. Receipts last until the day ends, kept per device. When the Teams asks or the chats and threads can't be read on a poll, their notices aren't taken as gone.
- **Finding them:** "3 need you" in Devis's head goes to each open notice in turn, oldest first, flashes it and puts the keyboard on its first control. While open ones are scrolled out of view, a pill over the chat says how many are above (or below) and goes to the nearest. A domain card's warning goes to its notice.
- **→ To-do:** **To-do** takes the ask on: the notice leaves at once (a receipt stays, and the count drops), and a to-do takes its place in To-dos, worded from the ask ("Answer api: Which region?", "Allow or deny api: Run npm test", "Confirm api's repositories", "See why ui's turn failed", "Review the validation chain api proposed", "Look at the failed validation run", "Review PR 17701581: Add ARM staging (Dana asked)", "Confirm the canary date (Dana Lee in Teams)", "Approve the plan (Ann Lu by email)"). A toast offers **Undo** for six seconds (longer while the pointer is on it), which puts the ask back. The keyboard moves to the next notice's To-do, or to the new to-do. The domain's card keeps its warning, since the ask is still open; its label and jump go to the to-do instead.
- **Ask Devis:** attaches the notice to your next message, shown as a chip on the message box ("With Dana Lee's ask to review PR 14231. Devis sees it with your message.", ✕ to drop it). The message Devis gets starts with `[Needs you: <its name>]`, then the item's details (what to do, the domain's and worker's ids, the question and its choices, the PR, who asked and what they wrote) and a `---` line, then your words. Your bubble shows only the name over your words. A send that fails keeps the chip.
- **From Teams:** see [Teams: PR review asks](#teams-pr-review-asks). Under what the latest asker wrote come up to two more people who asked about the same PR, and the Copilot review the app started of it, or why it couldn't. **Review PR** opens it in [the PR window](#the-pr-window), even a PR not in your list; **Open in Teams** opens the message in the Teams app (the browser when Teams isn't installed). Dismiss takes it out at once.
- **From chats and email:** see [Communication](#communication). One per conversation, from its latest day that says so, this week, with what they need. **Show in Communication** opens it in the Communication tab, selected and in view; **Open in Teams** or **Open in Outlook** opens the chat or the email. It leaves by itself once you write back (the next summary clears it). Dismiss says nobody waits: the conversation stops waiting on you that day and before, in Communication too, until someone asks again. A chat with an open PR review ask from Teams leaves its review line to that ask, which opens the PR.
- **Layout:** there's no Needs you panel. A saved layout that has one drops it, and its column too if that was all the column held. The default layout puts To-dos and the Note on the left. Switching back to the panel brings it back (see [Where what needs you shows](#where-what-needs-you-shows)).

#### Domains

The third pane's title is three tabs, **Domains**, **Communication** and **Meetings** (see [Communication](#communication) and [Meetings](#meetings)); the one showing is bright and underlined, Left and Right (Home and End) move between them, and the app remembers which was open. Each tab has its own sub line, tools and body.

Sections in order: Running, Open domains, then Done today.

- **Running:** a worker is mid-turn, including one waiting on your answer. Its pill names the tool it's using.
- **Open domains:** open domains with no running worker, including ones whose worker finished a turn or failed. Finished turns lead, then untouched domains.
- **Done today:** domains finished today and PRs you approved today. Earlier work stays in History.
- **Waiting on you:** a domain never moves because something waits on you. Its card stays in its section with an amber border, and its warning icon says what's waiting ("Needs you: api: Run npm test") and, clicked, scrolls to the ask under Needs you (or to its notice in Devis's chat) and puts the cursor on it. The ask itself is answered there, not on the card.
- Empty sections stay quiet: Running, Open domains and Done today hide.
- The head holds the service filter, History and **+ Domain**; in a narrow pane the buttons show icons only. The footer sums up the board ("1 needs you · 1 running · 2 open").
- Clicking a domain card, or its title, opens the domain.
- A domain's pull requests show as chips under its title (`PR 17553390 · Active · 1 of 2 required approvals`), up to two, open ones first, then "+N". A chip turns amber when the PR needs someone: rejected, waiting for its author, a failing check or merge conflicts. Clicking one opens the PR window.
- A domain card has no visible menu button. Right-click it, or focus it and press Shift+F10 or the Menu key, for its menu; the actions, permissions and disabled states are the same as before.

#### Pull Requests

A Workspace panel of its own, right after Domains by default. It has two parts, **My PRs** and **Reviews**, and each one folds. The head counts both and says how many of your PRs have new comments, and its refresh button reads the PR list again. The Domains service filter applies to both parts.

- **My PRs:** every PR you opened, drafts included. New comments or replies lead, then PRs a reviewer rejected or is waiting on, then published PRs by their last push, then drafts.
- **Why it's on top:** the line under the title says what happened ("2 new comments · Dana and Lee", "Rejected by Lee", "Waiting on you · Dana"), or Draft.
- **New activity:** when a new comment lands, or a PR starts needing you, its row flashes once. Opening the PR marks its notifications read, in the bell too.
- **Reviews:** other people's PRs. Ones someone asked for in Teams lead, with an amber "Asked by Dana" link that opens the message in Teams. The rest go newest first, by the latest of a Copilot review, your comment or vote, the author's push, or when it opened. The line under the title says which ("Copilot reviewed", "You commented", "Pushed").
- **Search and filters:** a search box and chips for **Assigned** (you're a reviewer), **Copilot reviewed**, **Weighed in** (you voted or commented) and **Drafts**. Chips combine. When nothing matches, one line says so, with **Clear search and filters**.
- **Loading more:** 20 show at first. Scrolling to the end, or **Show 20 more**, adds the next 20. For a busy project the service reads only the first page of its active PRs, so past the end the panel reads the next page from Azure DevOps, by itself while you scroll or with **Load older pull requests**. A page that fails says so, with **Try again**.
- **Which PRs load:** Settings > **Organizations & projects** decides. An org with no projects loads only PRs where you're a reviewer. A project loads all its active PRs. A project too busy to page through, like msazure/One, can be narrowed to repos by adding `Project/Repo`; its chip then reads `One / ServiceLinker-PortalExtension` and only those repos' PRs load, older pages and Inbox discovery included. Adding the bare project again makes it whole; removing its last repo removes the project rather than widening it. Pipelines stay per project.
- **Every row:** has **Copilot review**, and its chip once reviewed or failed. While a review is queued or running the button becomes a stop button ("Stop the Copilot review", rose on hover). Clicking a row opens the PR in [the PR window](#the-pr-window).
- **Right-click:** a row's menu (also Shift+F10 or the Menu key on a focused row) has **Open in Azure DevOps** (with the ADO icon), **Open in separate window**, **Add to to-dos**, and **Copy link** (**Copy N links** when the row is part of a multi-selection). Except for Add to to-dos and the copy entries, which take the whole selection when the row is part of one, the menu acts on the row you pointed at, and it never changes the selection. While it's open the row shows a quiet fill.
- **To-dos from PRs:** **Add to to-dos** (**Add 3 PRs to to-dos** on a multi-selection) makes "Review PR 123: Fix login", or "Follow up on PR 123: Fix login" for your own PR. PRs already in your to-dos are left out ("1 already in your to-dos"); when all are, the entry reads **In your to-dos**, disabled. A toast says what was added, with Undo. A PR in your to-dos shows an **In to-dos** chip on its row. The to-do remembers the PR (`pr:<org>:<id>`, the key a PR has in its organization, with its project and repo), so adding it again gives back the same to-do. One to-do a PR: a PR whose Teams ask is already in your to-dos (see [To-dos for asked PRs](#teams-pr-review-asks)) counts as in them, and adding it gives that one back. It ticks itself, "Done by itself · the PR was completed" (or abandoned), once the PR closes: a PR in the panel's list, loaded in the last 15 minutes, is open; any other, and any once that list is older, is asked of Azure DevOps on a Today poll, each at most every 15 minutes and ten per pass (`todo-prs.mts`). A PR that can't be read leaves its to-do alone. Checked off or reopened by hand, it's yours and never ticks itself.
- **Selecting:** the head's **Select** button (`aria-pressed`) turns on select mode, which puts a checkbox on every row. Ctrl/Cmd+click toggles a row and Shift+click selects the range from the last one, either of which also turns select mode on; in select mode a plain click toggles. Selected rows take `accent-tint`. Esc ends select mode. Folding a section, searching or filtering drops hidden rows from the selection, so a bulk action never touches a row you can't see.
- **Bulk bar:** while selecting, a bar above the rows holds a tri-state select-all checkbox that reads "N selected" (or "Select pull requests"), **Clear**, **Copy links (N)**, **Stop reviews (N)** when selected PRs are being reviewed, and **Review (N)**. Review queues a Copilot review for each selected PR that isn't already being reviewed, and one toast reports what was queued, skipped or failed. Hide/Restore from the old My feed went away with the feed.
- **The review queue:** while Copilot reviews are queued or running, a strip at the top of the panel reads "Copilot is reviewing 2 · 3 waiting", with **Stop all**. Stopping a review (here, on its row, in the bulk bar or in the PR's review card) takes a queued one out of the queue and aborts a running one's session. The PR's review then reads **Review stopped**, nothing is announced, and **Review PR with Copilot** starts a new one. A stopped review that Teams asked for isn't started again for the same push. Stop all doesn't pause the queue: a review queued afterwards runs.
- **Saved layouts:** a layout saved before this panel existed gets it right after Domains.

#### The PR window

A PR opens in a window of its own, the same detached-window pattern as View changes, and it shows the complete PR detail page (head, command bar, Review, Description, Discussion, Files). There is one: opening PR A creates it, opening PR B brings it forward and swaps in B, and the latest open always wins, so rapid clicks never leave a stale PR or its state behind. Closing it lets the next open create a fresh one at the same bounds. Changes made there (a vote, a review) show in Workspace at once. A `?prId=` deep link opens the same window.

#### The To-dos window

The full to-dos view, a window of its own (`todos.html`), opened by the expand button in the To-dos head. It is neither a code window nor the PR window, and it reuses neither. There is one: opening it again brings it forward with its search, filter and scroll as you left them, and closing it lets the next open create a fresh one. It opens at 760 × 860 (460 × 420 at least), centred on the main window's screen, moves with the service when the port changes, and follows the interface size.

- **My work:** the Workspace pane and its expanded window use the same two full-width tabs. **To-do** shows open items by priority, including their open subtasks. **Done** shows completed items newest first, grouped by local completion day, with the time and, for subtasks, the parent title. Checking off or reopening an item moves it to the other tab without switching views. Left and Right switch tabs; Home and End go to the first and last. The window title reads "My work (N) · Devis".
- **Toolbar:** search stays within the selected tab. On **To-do**, the **All**, **Today**, **Overdue** and **Upcoming** chips filter open items. Parents provide context for search and due-date matches. Adding under Today sets the due date to today. Both tabs keep the existing row actions and selection tools.
- **In step:** a change in either window shows in the other at once (`BroadcastChannel`), and the window reads the list again every 15 seconds while it's showing and whenever it gets focus. When the first read fails it says so, with **Try again**.
- **Opening a domain:** a to-do's domain chip, or Open its domain, opens the domain in the main window's Workspace and brings that window forward. An S360 to-do's chip opens the item in the main window's S360 drawer the same way; a PR to-do's opens [the PR window](#the-pr-window).

#### The Artifacts window

A domain's files in a window of its own (`artifacts.html?domain=<id>`), opened from the domain's [Artifacts tab](#the-domain). There is one per domain: opening a file again brings that domain's window forward on the file, and another domain's files get a window of their own. It opens at 1080 × 820 (560 × 400 at least), centred on the main window's screen, stepping 28px down and right past another Artifacts window already there. It moves with the service when the port changes, keeping its open file, follows the interface size, and closes with the main window. The title names the domain ("Devis app development · Artifacts").

- **Files and the file:** the domain's files are on the left, in the tab's order with their size and age. Markdown opens as a live preview with diagrams; other text opens as plain text. Both are edited in place and save themselves. All files except note.md have **Delete**. With no file asked for, note.md opens; it reads as empty until someone writes it. Up, Down, Home and End step through the files.
- **Media in Markdown:** both `[Walkthrough](demo.mp4)` and `![Walkthrough](demo.mp4)` show a player with native controls, without autoplay. Both forms show pictures inline too. Use a file in the same domain's Artifacts folder; for spaces use `Walk%20through.mp4` or `<Walk through.mp4>`. A failed preview names the file without hiding the rest of the note. Editing a block always shows its original Markdown.
- **Pictures, videos and other files:** selecting a picture (`.png`, `.jpg`, `.jpeg`, `.gif`, `.webp`, `.bmp`, `.ico`, `.svg`, up to 20 MB) or video (`.mp4`, `.m4v`, `.webm`, `.ogv`, `.mov`) opens it in place. `GET /api/jarvis/artifact/raw` streams these files from the domain's folder, supports byte ranges for seeking and keeps SVG sandboxed. Playback depends on the codec. If the preview fails, **Show in folder** selects the file in File Explorer. Other UTF-8 files can be edited; binary files, text in another encoding, and text over 600,000 bytes or 200,000 characters show their size and **Show in folder** instead. note.md and recap.md are always text, so a stray byte can't lock the shared note.
- **Asking for a file:** the hash names it (`#file=design.md`, with `&edit=1` to open its last block with the caret at the end), so the tab, and the shell bringing the window forward, can point it at another file. A file that's no longer there says so, and note.md shows instead. A file that isn't text shows rather than opening the editor.
- **Editing:** Click a Markdown block, or focus it and press Enter, to edit its source while the rest stays rendered; a plain-text file is one block. Escape closes the block. Links, media, diagram controls and text selection still work, and new-note links put the caret at the end. There is no Save or Cancel: the file saves 0.7 seconds after you stop typing, and at once when you leave the block, press Escape or Ctrl+S (which keeps the block open), switch files, or hide the window. Closing the window mid-edit still sends the last text. The head says "Saving…" and "Saved". A save that fails says why, retries by itself (backing off to once a minute), and offers **Retry**; until it saves, switching files or starting a new note is refused with a toast, so nothing is lost. Every save names the version it started from. If a worker changed or deleted the file meanwhile, autosave pauses and you choose: **Keep mine** writes your text over it, **Use the saved one** drops your edit.
- **In step:** the window reads the list again every 10 seconds while it's showing, whenever it gets focus, and when asked for a file. A file a worker rewrote reloads; one deleted says so and note.md shows. Saves, new notes and deletes here tell the Workspace at once (`BroadcastChannel`), and the domain's Artifacts tab reads its list again.
- **Ask the creator:** select text, in the preview or in the block you're editing, and an **Ask [worker]** pill appears by it; right-click the selection for the same ask and Copy. Without a known creator, the pill and the menu list the domain's workers. With nothing selected, the bar's **Ask [worker]** asks about the whole file. Each ask adds a question to the same [batch workflow as Code Changes](#asking-the-worker): edit or remove asks, preview the numbered message, then **Send all**. A busy worker gets the batch after its current turn. Numbered replies appear in **Sent**. Queues are separate per domain and worker and never mixed with code asks. Devis remembers the creating worker for new files made with its Artifacts tool. For a shared note, a legacy or externally created file, or a creator no longer on the domain, choose a domain worker explicitly.
- **A removed domain:** the window says the domain is gone, with Close window. Text that hadn't saved yet stays on screen, read-only, as "Unsaved [file]", so it can be copied.

#### To-dos and the quick note

Your own list and scratchpad in the Today pane. They belong to no day and no domain, and stay until you change them. The expand button in the To-dos head opens them in [the To-dos window](#the-to-dos-window).

- **To-dos:** type in the To-do tab and press Enter; the box clears at once for the next one, and comes back if the save fails. Check an item off to move it to the Done tab, or reopen it there. Double-click a to-do, or use its edit button, to change it: Enter keeps the change, Escape drops it, clicking away keeps it. Alt+Up and Alt+Down move the focused one; the row's move buttons do the same. A row's tools float over its end on hover or focus, so they never squeeze the text. Changes show at once and roll back if the app refuses them.
- **Subtasks:** any to-do can hold subtasks, and they can hold their own, with no depth limit. Add a subtask opens a box under the to-do (Enter adds, Esc closes). A to-do with subtasks gets a chevron that folds them (remembered, and ignored while searching or filtering) and a "2/5" chip of how many are done, which turns calm when all are. Checking off a to-do checks off everything under it; reopening a subtask reopens the to-dos above it. A done to-do takes no new subtasks until it's reopened. Subtasks move only among their siblings.
- **Priority:** a top-level to-do can be High, Medium or Low, set from its menu; subtasks take none and stay under their parent. The open list runs High, Medium, Low, then the rest, and a to-do given a priority goes to the end of that group. A flag chip names it, and the check box takes its tone (critical, caution, accent). Moving keeps a to-do inside its priority group.
- **Due dates:** any open to-do or subtask can have one: Due today, Due tomorrow, Due next week (Monday), Due on a date…, or No due date. Its chip reads Today, Tomorrow, a weekday within the week, "3 days ago", or "May 21" (with the year when it isn't this year), and its tone says overdue, today, within a week or later; hovering spells the date out. Clicking the chip changes the date. On a done to-do the chip goes quiet.
- **The menu:** right-click a to-do, or focus it and press Shift+F10 or the Menu key, for every action on it: Check off, Edit, Add a subtask, Move up and down, Start a domain…, Open its domain, the due dates, the priorities (top-level only) and Delete. A done one offers Reopen, Open its domain and Delete. The current due date and priority are checked. Inside a multi-selection, **Start a domain from N selected to-dos…** leads the menu, and the rest still acts on the to-do you pointed at. A text box keeps its own menu.
- **Selecting:** the head's select button (`aria-pressed`) puts a checkbox on every row; Ctrl/Cmd+click toggles a row and Shift+click selects a range, either of which also turns select mode on, and in select mode a plain click toggles. A bar above the list holds a tri-state select-all that reads "N selected", **Clear**, **Due** (a menu), **Check off** (or **Reopen** when every pick is done), **Delete**, and **Start domain (N)**. Esc ends select mode. A selected subtask under a selected to-do counts once, with its parent.
- **Deleting:** a to-do takes its subtasks with it. Deleting one with subtasks, or several at once, asks first ("Its 3 subtasks go with it. You can't undo this."). Clear done removes done top-level to-dos and everything under them.
- **Starting a domain:** **Start a domain…** on one to-do, or **Start domain (N)** on a selection, opens the Start dialog: a title (one to-do's own text by default), description, folder (showing the folder it will make), instructions for the workers, and the model. With several to-dos, **Workers** chooses how they split: **One worker** for all, **A worker per to-do** (8 to-dos at most), **A worker per [n] to-dos** in list order, or **Share them across [n] workers** dealt out in turn. A live plan shows who takes what ("Worker 2: Fix login · Add tests"), and the confirm button counts them ("Start domain · 3 workers"); more than 8 workers can't be asked for. Open subtasks go with their to-do. The service creates one domain whose description lists the to-dos as an outline, links each to-do to it, and starts the workers one at a time, each briefed with its own to-dos. A toast says how many started, or which ones didn't, and the domain opens. A started to-do shows the domain as a chip that opens it.
- **Limits:** a to-do is one line of up to 500 characters; 500 can be open at once, subtasks included, and the newest 200 done ones are kept. A reopened top-level to-do goes to the end of its priority group.
- **From Needs you:** a to-do made with **To-do** shows, under its words, the domain and who asked; that line opens the domain. One made from a Teams ask shows the PR and who asked instead, and that line opens the PR window once Azure DevOps filled the ask in (the message in Teams before that); its menu has **Open the PR** and **Open the message in Teams**. Such a to-do is the PR's one to-do: an open to-do about the PR, however it was made, takes the ask out of Needs you, and **To-do** on it gives that to-do back ("It's already in your to-dos", no Undo). With [To-dos for asked PRs](#teams-pr-review-asks) on, the scan makes these by itself. One from a chat or email thread shows the conversation and who, and opens the chat in Teams or the email in Outlook. It remembers the exact ask (a worker's oldest open request, its failed turn, the validation proposal, the failed run, or the Teams ask), so a worker's next question is a new item, and taking on the same ask twice gives back the same to-do. Once the ask is gone (you answered, the worker ran again, the proposal was accepted or dismissed, the run was looked at or rerun, the domain closed, the Teams ask closed or was dismissed, or the chat or thread stopped waiting on you), the to-do ticks itself and reads "Done by itself · no longer waiting on you". It does so once, and only while you haven't checked it off or reopened it yourself: after that it's yours. A failed turn is known by when the worker failed, so switching its model doesn't make it a new ask. The service checks on every Today poll, from the same ask keys Needs you uses (`jarvis-needs.mts` mirrors `needsItems`). When a domain's validation, the Teams asks, or the chats and threads waiting on you can't be read on a poll, to-dos from those asks are left alone rather than ticked. Agents see where a to-do came from ("from Needs you: Canary scope").
- **From S360 and PRs:** a to-do made from an S360 item or a PR carries a chip that opens it in Devis: the S360 drawer with the item picked, or the PR window. Its menu adds **Show the S360 item** or **Open the PR**, and **Open in S360** or **Open in Azure DevOps**. See [S360](#s360) and [Pull Requests](#pull-requests) for how they're made and when they tick themselves.
- **Quick note:** free text, up to 50,000 characters, saved 0.7 seconds after you stop typing, and at once when you leave the box or the tab. The head says "Saving…", "Saved 2m ago", or "Devis added 5m ago". Closing the window mid-edit still saves it, since the background service outlives the window. An edit that couldn't save before the page went away (the service restarted, a conflict was open) is kept in the page's storage and saved on the next start, merged with anything added since, even if the Workspace isn't opened.
- **Edits never collide:** every save names the version it started from. If Devis added to the note while you typed, the save is refused, Devis's paragraph goes below your text, a line says so, and the merged note saves. Your caret stays where you were typing. A note changed some other way (another window) can't be merged safely, so you choose: Keep both, Keep mine, or Use the saved one. A save that fails keeps your text and retries, backing off to once a minute.
- **For agents:** the Lead and every worker can read both when you ask: open to-dos with their ids, subtasks indented under them with their priority and due date, the last ten done, and the quick note. Both can add a to-do, or a subtask under one by its id, with an optional due date (`YYYY-MM-DD`), and set or clear a to-do's due date. The Lead's `devis_notes` can also check one off (with its subtasks), and add a dated paragraph signed Devis to the end of the note. A worker's `user_notes` can only read, add and date. Neither can edit or delete what you wrote. To-dos an agent adds carry its name as a small badge. The Lead's and the workers' briefs tell them the notes exist, so "check my to-dos" works anywhere.

#### Status updates

- **Who posts:** a worker posts one with its `domain_status` tool before it ends each turn. If it forgets, the first real sentence of its reply becomes the update; headings and lead-ins like "Here's what I did:" are skipped. The Lead posts with `devis_post_status` when you ask, and you can post from the domain card.
- **Rules:** every path goes through the same check. An update is one plain line of up to 160 characters, with Markdown markers removed. The same line from the same author within 10 minutes counts once. A domain takes at most 100 updates a day, so a runaway worker can't flood it.
- **Where it goes:** the database holds the update and a line goes into History. The timeline is the domain's progress record, so updates aren't copied into note.md.
- **On the card:** the domain's latest update shows on its own line under the domain, with the author and age, even if it's from an earlier day. "N updates today" opens the day's timeline with a box to post one and **All updates**, which opens the domain's whole timeline; a domain with none shows "Post status".

#### Today so far

The first block in the Today pane: a short write-up of where things stand. What each domain is doing is on its card in Domains, and what waits on you is under Needs you (or in Devis's chat).

- **Write-up:** two to four short bullet points, one per domain or for the PR queue, written by a short-lived Copilot session with no built-in tools and no custom instructions. Like every session, it has the MCP servers on, but its brief gives it only the Today data and asks for text. Domain names in it are links to their cards: they flow with the text however long they are, and Enter or Space follows them. Clicking one scrolls to the domain's card and highlights it, unfolding Domains or clearing its service filter first when the card is hidden. Before the day's first write-up, a line says it comes once there's news. The block shows once Today has a domain.
- **When it's written:** the day's first write-up comes once Today has been quiet for 90 seconds. After that, at most one automatic write-up an hour, and only if Today changed: an hour after the last one, it waits for 90 quiet seconds, or 5 minutes if Today keeps changing. Time passing alone isn't a change. Refresh writes one now and restarts the hour. A failed attempt retries after 5 minutes, at most 3 times for the same Today. Automatic write-ups stop at 40 a day; Refresh still works up to 200.
- **Check before showing:** a write-up is dropped if it's empty, too long, has more than four points, has text outside the list, has links or Markdown other than bold (which is removed), or names a domain or `#id` that isn't in the Today data. When it's dropped, the head says "Write-up unavailable" with Retry, and today's last good write-up stays dimmed. A reply written as prose is taken a sentence per point, and older prose write-ups show the same way.
- **Freshness:** the head says "Updated 40 min ago". Between write-ups the narrative stays as written; the cards are always current. "Updating…" shows only while a write-up is being written, with the last one dimmed. Only today's write-ups show at all.
- **Collapse:** the block folds to a one-line summary ("1 needs you · 2 moving · 1 done", each domain counted once) and remembers that. It covers every service, like the rest of Today.
- **History:** write-ups are kept for 30 days. The Lead reads them with History, so you can ask how a day went.

#### The domain

A sheet that fills the panel area in Devis's column, below the column grip and above any status footer. The neighboring columns stay in view. Communication, Meetings and S360 open in the same space. The domain is on the left and a chat with its workers on the right. The left side, its tab strip included, takes up to half the width (404–864px) by default, so a validation chain's stages fit side by side. Drag the border between them to resize: the domain keeps at least 384px and the chat 380px, also as the window shrinks. With the border focused, the arrow keys move it (Shift for bigger steps), Home and End take it to either limit, and Enter or a double-click puts it back to the default. Every domain sheet opens split the way the last one was left. When the sheet is under 900px wide, it stacks, with no border to drag.

- **Left:** four tabs in an icon strip down the left edge, like VS Code's activity bar. Each icon's tooltip names it, and it carries the tab's count or dot. The open tab is remembered per domain. Clicking the open tab, or Ctrl+B (Cmd+B on a Mac), folds the panel to the strip and gives the chat the width; clicking any tab, or Ctrl+B again, opens it on that tab. The fold is one setting for every domain, kept across restarts, and opening a domain on a tab (a card's PR or validation chip) opens the panel. Arrow keys, Home and End move along the strip. When the sheet stacks, the tabs are named tabs above the panel and nothing folds.
  - **Status:** the domain's facts on top: the work item (type, state, parent, link) or "None: a custom domain", the service and when it was added, the domain's folder, each worker's worktrees and branches, and the description. Then the box to post an update, then every update since the domain started, not just today's: newest first, grouped by day (Today, Yesterday, then dates), 200 at a time with Show older.
  - **Pull requests:** one head row, then a card per PR. Words that only explain sit in tooltips (and screen-reader text); icons, tone bars and position carry the rest. The head row says how many need you, then icon buttons: **Expand all** / **Collapse all** (both only with two or more PRs), refresh, whose tooltip says when Azure DevOps was last checked, and **Link PR** (+), which takes a pasted link. The card's head shows the title, with its state in Azure DevOps only when it isn't Active (Draft, Completed, Abandoned), then one short line (repo and PR number; the tooltip adds its branches, age, author, where it came from and its worker), then short chips. What to act on keeps its words (rejections, "Waiting for author", merge conflicts); the rest are an icon and a number: approvals "✓ 1/2", comments, and checks as one tone icon. The full wording is on hover. A folded card's chips also name what's waiting inside: the comments or builds icon with a word ("Plan ready", "Failed"). The title opens the PR in the app's own PR view; the arrow opens it in Azure DevOps; anywhere else on the head, or the chevron, folds the card. The card's **⋯** says where the PR came from and its worker, and has **Review comments now** when no comments wait, and **Unlink from the domain**, which takes off a PR the app or you linked; one linked to the work item in ADO stays. The body holds only what waits on you: **Builds** (failed blocking builds and what the worker proposes) and **Comments** (new reviewer comments and its proposal for each), each under one header line with its icon, count and state; the worker's summary is on the header's hover. A card with neither has no body. Each item's head names who and where (or the build) with a link to the thread or build, and a small mark when the worker isn't highly confident (the level on hover). Then the comment, clamped to two lines, or the build's cause, and the plan on one line, all in full on hover with the files it touches. A choice lists its options by label, a star on the recommended one, each option's plan on hover. The action menu sits beside **Why** (the worker's reasoning) and **+ Note** (a note for the worker); a reply box starts one line tall and grows as you type. Nothing is posted, rerun or changed until you accept. With no PRs, the tab says "No pull requests yet." with the rest behind an info icon. Cards that need you (a plan to review, failed builds, a rejection, conflicts) open by default and the rest stay folded; a lone PR always opens; your choice is remembered per domain and PR. Open PRs come first, those needing attention on top; finished ones still carrying feedback stay, and the rest fold under "N finished". The tab's count is the number of PRs; its dot takes the tone of the PR review that matters most.
  - **Validation:** selecting a run shows its stages. On hover or keyboard focus (always on touch), **Ask agent** attaches the run to an unsent worker draft. **Remove record** removes a finished run from this domain's history after confirmation; it doesn't delete builds. See [A domain's validation chains](#a-domains-validation-chains).
  - **Artifacts:** the domain's files, every kind, note.md first, then recap.md, then the rest, newest first, each with its size and age; pictures have a picture icon. Opening one shows it in [the domain's Artifacts window](#the-artifacts-window), where files are read, edited and deleted. **New note** creates a file (`notes.md`, `notes-2.md`… by default) and opens it in that window's editor. The list reloads as workers write, and when the window changes a file. The tab has no count. The card's **Artifacts** button opens the domain on this tab.
- **Head:** Open in Azure DevOps, Mark done or Reopen, Remove, and Close. Escape closes it; the draft in the chat box stays for next time.
- **Workers:** each tab and the selected worker's chat header show the short name (such as `worker-2`) and a status dot. Hover the name for the state, full name and folder; the header also gives the current activity and last update. Screen readers get the state without relying on color. The name on disk and the session ID don't change. Remove stays in the header; the model, effort and approvals pickers sit over the message box (see [Chatting while it works](#chatting-while-it-works) and [Workers and approvals](#workers-and-approvals)).
- **Collapse domain pane:** the split-panel button above the four domain icons hides the details, not the icons. Use the same button to reopen the last tab. The button and Ctrl+B share one preference; the narrow, stacked view doesn't need either.
- **Chat:** the worker's conversation, its turn as it happens, and its questions and approvals with the same Allow, Allow all and Deny as Needs you. A message you send shows right away, faded only until the app has it. While the worker works, a message is queued or sent into its turn; see [Chatting while it works](#chatting-while-it-works).
- **Slash commands:** type `/` for a list of the Copilot CLI's commands, then your skills, filtered as you type. Arrow keys move, Tab or Enter picks, Escape closes the list. A skill runs as a turn and shows as you typed it (`/no-ai-slop tighten the intro`), not as its full instructions. Commands that answer with text, like `/usage` or `/mcp`, show their output in the chat, and ones that offer choices show them as chips. Command output isn't saved with the conversation.
- **What's left out:** `/cwd`, schedules (`/every`, `/after`), `/remote` and `/sandbox`. They move the worker to another folder, or schedule work the app wouldn't see. Typing one explains why. `/plan` and `/autopilot` point at the approvals picker instead.
- **/model:** the app switches the worker's model itself and keeps the conversation, so your saved CLI default stays as it is. It keeps the reasoning effort when the new model takes it, and runs mid-turn too: the switch applies when the turn ends. With no model named, it lists every model your Copilot can run.
- **/btw:** opens a side chat about the conversation; the worker never sees it. See [Chatting while it works](#chatting-while-it-works).
- **Skills:** a worker loads skills from the repo (`.github/skills`, `.agents/skills`, `.claude/skills`), then yours (`~/.copilot/skills`, `~/.agents/skills`, `~/.claude/skills`), then your enabled CLI plugins. Only skill folders: the CLI's full config discovery would also start your Copilot extensions, which ask for access before the worker's first turn.
- A message starting with `/` and a name runs that command. A path like `/src/app is slow` is sent as a message, and `//` sends a message that starts with one slash.

#### A domain's pull requests

The app finds them itself instead of asking the worker, and checks each one against ADO before linking it.

- **The work item's links in ADO:** for a work item domain, the source of truth. Anyone's PRs, of any age, including ones you opened by hand.
- **A command that created a PR:** `az repos pr create`, a REST POST to `pullrequests`, or the ADO tools' create. The app reads the PR from that call's output. A worker only reading a PR link doesn't count.
- **The worker's branch:** after each turn, and on every sync, the app notes the branch each worker's folder (or each of its worktrees) is on (never `main`, `master`, `dev`, `develop` or `trunk`) and links your PRs from it.
- **`domain_link_pr`:** a backup tool for a PR a worker opened another way. It takes a link, or a number when the worker works in one repository.
- **Link PR:** you paste any PR's link.
- **Rules:** what a worker creates, links or branches from counts only if you opened it after the domain started (5 minutes of clock slack). Unlinked PRs stay unlinked until you link them again or ADO links them to the work item. Each PR is linked to a domain once; the strongest source is kept.
- **Kept current:** opening the domain reads its PRs, with checks and open comments, at most once a minute; Refresh reads them now. A background pass every 5 minutes keeps Today's chips current for domains that can have PRs.
- **PR cards:** the open-comment icon and count sit beside the PR number, not on a row of their own. In a narrow pane the repository name shortens first. With no open comments, the count is hidden.
- **Worker instructions:** for a work item domain, workers are asked to link the work item when they create a PR (`--work-items`), so ADO stays the source of truth.
- **Elsewhere:** the Lead sees each domain's PRs in `devis_today`, the recap prompt lists them, History records links and unlinks, and a removed domain's `domain.json` names them.

#### A domain's validation chains

A domain can own several pipeline chains that prove its change works: build the branch, deploy it to a test environment, run the tests. Each has a name and a purpose ("Quick build check", "Full deploy and test"), and the domain's workers share them and pick the one whose purpose fits. They're ordinary chains (same canvas, same runner) with an owner. A domain holds up to 12.

- **Getting one:** **New chain** at the foot of the list. Ask a worker to propose one, or build it yourself: give it a name and a purpose, then copy a saved chain into the domain or start an empty one in Pipelines. Nothing is created until you accept a proposal, and nothing runs until you say so (or a chain's settings let workers run it).
- **What a block builds:** a branch you type; one of the domain's PRs, read when the block queues so new commits are picked up; or **whoever runs it**: the worker's checked-out branch, or the source branch of the PR the run is for. A chain with a block that follows its runner needs a target, and a run without one is refused with why. If a PR can't be read, the block errors with why instead of building another branch.
- **Runs at once:** one chain can have several runs going, each its own instance that records who started it (you, a worker, Devis, or Auto-rerun) and what it's for (a worker's branch or a PR). **Runs at once** is per chain: one at a time, parallel (up to 3), or **Auto**, the default, which is one at a time when a block's name reads like a deployment and parallel otherwise. A domain runs up to 6 at once. A run that can't start yet waits in the chain's queue (up to 10) and says why: "Waiting for W1's run to finish", "Behind 2 earlier requests", or "Waiting: the domain has 6 runs going". Asking again for a run that's already going or waiting gives back that run, not a second one.
- **The tab:** a list and the picked chain. Words that only explain sit in tooltips (and screen-reader text); icons, tone bars and position carry the rest.
  - **The list:** each chain with its state icon, its name and when it was last used. The tooltip has its purpose, pipeline count, state and who ran it last (or "Not run yet"). Proposals are marked **Review**; **New chain** comes last.
  - **The head:** the chain's name (its tooltip says who proposed it), then **Open in Pipelines** (an icon), **Run**, whose menu has **Run for** each worker and PR, and **Run all N chains…**, and **⋯**, with **Settings**, **Save as a reusable chain**, and **Remove chain**, which waits until the chain's runs stop and its queue is empty. Its purpose follows on one line ("No purpose yet." with **Add one**). Run confirms first with every pipeline and what it builds; for a chain that follows its runner it asks **Build whose code**. How it runs (one at a time or parallel, whether workers ask first) is in Settings.
  - **Settings:** opens right under the head from the ⋯ menu (or **Add one**), and closes with its ✕ or Escape: Name, Purpose, Runs at once, and the options below, each with a short label and the details on hover.
  - **Runs:** the run picker, like GitHub Actions. Newest first, one line each: a state icon, who ran it, a mark for who it was for, its progress, and when, with the duration when there's room; the words are on hover. Queued runs come first. The list shows the newest 3, plus a running run and any failed run you haven't dismissed, with **Show all N** (the newest 20, then **Show fewer**). Filter chips by runner ("All", then each runner with how their latest run went). Clicking a row shows its stages below. A queued run has **Cancel**, a running one **Stop**, and a failed one **Got it** (✕). Until you click Got it, a failed run is listed under Needs you (or is a notice in Devis's chat).
  - **Stages:** the picked run (else a running one, else the newest), left to right. Each block shows its name and its status in that run; the status chip opens the build in Azure DevOps, with the build number on hover. Then only what's worth noting: its project when it isn't the domain's, the branch it built, or a branch or PR it's pinned to (following its runner or the default branch says nothing; the name's tooltip has the full path, project and branch). An info button shows why it's there (the proposer's reason and the evidence).
- **Repository branches:** each block on the tab lists the branches it sets for its YAML's repository resources ("templates on users/dana/fix") and has a **Repository branches** button (the branch icon in its corner, shown on hover or keyboard focus) that opens the same dialog as the Pipelines inspector, read on the branch the block builds. Save checks the change the way a proposal is checked: the YAML must compile with the branches and parameters, each alias must still be a repository resource (spelled as the YAML spells it), and each branch must exist in its Azure Repos repository. A failure is refused with why; what couldn't be checked (a lookup that failed, or a followed PR whose branch isn't known yet) saves with a warning toast. A done domain's button is disabled, and Save refuses a done domain or branches that changed since the dialog opened. Saving wakes the runner and adds a History event.
- **Options:**
  - **Workers can run it without asking** (off by default). Otherwise a worker asks you first. It can't be on while the chain deploys.
  - **Tell the worker when a run fails** (on by default) sends the worker who ran it, or else the one it was for, or else the domain's newest worker, the failed blocks, their failed steps, first errors and log links, and asks it to find out why. It says whether the worker can run it again or must ask.
  - **Rerun on new commits** (off by default) watches each runner's last run on its own: when the PR that run followed gets a new commit, that run starts again, labeled Auto-rerun. Turning it on watches from the current commit, and a run in progress isn't restarted.
- **Proposals:** a worker's `domain_validation` tool (or the Lead's `devis_domain_validation`) lists **candidates** with evidence the app checked: the builds the domain's PRs must pass (build policies), pipelines whose YAML uses those builds (two hops), chains you ran with them, and names that look like production. Then it **proposes** a new chain (with a name and a purpose) or a change to one of the domain's chains: each pipeline, what it runs after, the PR it follows, a branch, or whoever runs it, changed parameters, branches for its YAML's repository resources, and a one-sentence reason, plus what it left out and why. Several proposals can wait at once. The app refuses a proposal with every problem listed: a pipeline that doesn't exist or is disabled, an org you don't use, a PR not linked to the domain, a branch that doesn't exist (including a repository resource's branch, checked in that repository), a parameter value that doesn't fit, a repository alias the YAML doesn't have, a YAML that doesn't compile with its repository branches, parameters or repository branches on a classic pipeline, a pipeline listed twice, a cycle, or a pipeline that uses a build but doesn't run after the block that makes it. What it can't check (a branch outside Azure Repos) is a warning, not a claim.
- **Reviewing:** the proposal shows its stages, each block's reason and evidence (a check mark when the app verified it), what was left out, and the checks; a change says which chain it replaces. **Accept**, **Accept and run** (confirms first), **Accept and edit in Pipelines**, or **Dismiss** with an optional reason the proposer hears. Escape closes the reason box, not the sheet. Accepting a change replaces the chain's pipelines and keeps its runs and settings; it waits while that chain has runs going. A change to a chain that was removed is added as a new chain.
- **Running from a worker:** `domain_validation` **status** and **runs** show each chain, its purpose and settings, and its recent runs with who ran them. **run** takes one or more chains and a target: "mine" (the worker's own branch) or a PR. If every chain it picks lets workers run it, the run starts; otherwise it asks you first, like a shell command, under Needs you (or in Devis's chat). The Lead's `devis_domain_validation` can run chains too when you ask, for a worker or a PR, labeled as run by Devis.
- **Automatic proposals:** a setting for every domain, off by default: when a domain gets a pull request and has a worker but no chains or proposals, its worker is asked once to propose one.
- **Rules:** a done domain's chains can't run, from the domain or from Pipelines; reopening it can. Messages for a busy worker wait until its turn ends. The production flag is only a name match, and says so.
- **The card:** a chip sums up the domain's chains and opens the domain on this tab: "Validation · failed · Smoke-Tests (W1) +1", "Validation · 2 proposals", "Validation · 2 of 4 · Deploy-Test · 1 waiting", "Validation · 3 chains · not run", "Validation · all 3 passed", or "Validation · 1 of 3 failed". Its tooltip lists each chain, how it last went and who ran it. Needs you lists each proposal and each failed run as its own ask (who proposed it, or who ran it), or Devis's chat shows a notice for each, with Review the proposal or See what failed, and the card takes the amber Needs-you mark.
- **Elsewhere:** runs post a status line by "Validation" and History events; the Lead sees each domain's chains in `devis_today`; the recap prompt lists the runs; removing the domain stops its running runs, deletes each chain once its runs stop, and `domain.json` records every chain and how it last ran. A domain from an earlier version keeps its one chain, with its settings and runs.

#### Artifacts and the recap

- **The tool:** a worker's `domain_artifacts` lists, reads, appends to and writes the domain's artifacts. note.md takes appends only, so nobody wipes the shared note; recap.md is the app's to write. The Lead's `devis_domain_artifacts` lists, reads and appends. For either, reading a file that isn't text gives what it is, its size and its path, not its bytes; only text files can be appended to or rewritten.
- **Files:** Markdown, text, JSON, YAML, CSV, log or Mermaid files, with plain names and no subfolders. Up to 50 per domain and 200,000 characters each. Writes land whole: a reader never sees half a file.
- **Recap:** when a domain is marked done or removed, one of its workers writes recap.md: the goal, the approach and design, the key decisions and why, the outcome, and what's left open, under 300 words. It skips step-by-step progress. The worker is the freshest one that isn't busy; it gets the status timeline over the domain's whole life (the first 50 and latest 150 updates when there are more) and reads note.md and the other artifacts. A recap turn only reads: commands are declined and questions are answered with "the user isn't here".
- **Timing:** marked done mid-turn, the recap waits up to 20 minutes for a worker to finish. Reopened while it waits, there is no recap. A domain with no workers gets none.
- **Shown:** the Artifacts tab says who's writing it or why it failed, with Try again. A done domain without a recap offers Write recap. The worker's chat shows it as "Write the domain's recap (recap.md)."
- **Removing a domain:** it comes off Domains at once. Its running turns are stopped, a worker writes recap.md, its validation chains are retired (running runs are stopped and each chain deleted once its runs stop), and then the domain, its workers, its status lines and their Copilot sessions are deleted. Its folder goes too, with every worker's worktrees and their local branches; branches already pushed stay in Azure DevOps. The confirmation lists any worktree with uncommitted changes or unpushed commits. The Artifacts folder stays on disk with a domain.json saying what the domain was, its folder and worktrees, its PRs and its validation. Closing the window doesn't interrupt it; if the background service stops midway, the removal finishes on its next start.
- **Removing a worker:** on a domain with a folder, its folder, worktrees and local branches are deleted with its session, with the same warning. A worker on an older domain leaves the folder you chose as it is.
- **Old notes:** a domain.md from an earlier version moves into Artifacts as note.md the first time the domain's artifacts are read, without the `Status: …` copies, which the timeline already holds.

#### Workers and approvals

- Reads, the app's own tools, MCP tools and web pages (`web_fetch`) run without asking, and `web_search` is an MCP tool. Shell commands and file edits wait under Needs you (or in Devis's chat) with the exact command or file, and Allow, Allow all for this worker, or Deny.
- **Approvals:** a picker over a worker's message box, next to model and effort, and an Approvals field in its Start dialog. A worker starts on Ask before edits unless you pick another.
  - **Ask before edits** is the line above. **Edit automatically** runs shell commands and file edits without asking; Allow all switches to it. Either applies at once, even mid-turn.
  - **Plan:** the worker plans without changing anything, then asks to start. The plan waits under Needs you (or in Devis's chat) as a proposal, with **Start, ask before edits**, **Start on autopilot** when the runtime offers it, and **Keep planning**, or your own words. Starting runs the plan in the same turn and moves the picker to match; Keep planning or your words go back to the worker.
  - **Autopilot:** the worker works without asking until the task is done. Its turn ends on the `session.idle` after the runtime reports the task complete or autopilot stopped, not on the first idle.
  - Plan and Autopilot apply from the next turn; mid-turn the picker says "after this turn". The level is saved with the worker. A PR feedback review and a recap always run as Ask before edits and can't start a plan. The reviewer and side chats have no approvals picker.
  - **The Lead's picker:** the Lead's message box has the same four levels, saved with the Lead (`leadApprovals`) and kept across Start over. Plan and Autopilot apply from the next turn. The Lead has no Needs-you card, so in Plan it shows its plan in the chat and the exit-plan request is declined with that note; pick another level and write to the Lead to start it. **Start over** stops a running turn first, and closes side chats best-effort: a side chat that won't close no longer blocks the reset.
- Questions from `ask_user` show short choices side by side. Long choices get their own left-aligned row and wrap above the answer box. Answering resumes the same turn.
- When a worker asks you to decide on a draft or proposal, `review_with_user` puts the full, copyable text before the choices in chat and in **Needs you**. Simple questions keep their compact card. After you answer, the text and outcome stay in the originating chat, not the domain timeline.
- For a plain-text Teams message to one person, the card shows the resolved UPN or GUID. **Send to [recipient]** sends exactly the displayed message once, using the app's Teams connection. **Revise draft** and **I’ll send it myself** send nothing. A replacement needs fresh approval; neither the Lead nor a typed answer can approve it. A worker's direct `SendMessageToUser` tool is routed back to review. If delivery is uncertain, check Teams; the app doesn't retry.
- In a multiline Teams draft, blank lines, bullet markers and the numbers you wrote stay as shown. Delivery uses explicit line breaks; the draft is not parsed as Markdown or HTML.
- One turn at a time per worker; what you send meanwhile is queued or steered in (see [Chatting while it works](#chatting-while-it-works)). Stop aborts the turn, including one that is still resuming, and declines whatever was waiting. The turn ends once the runtime reports it isn't processing, or after 10 seconds, even if no event says so: aborting a session that's already idle emits nothing.
- A turn normally ends on the runtime's `session.idle`. That event is never saved or sent again, so if it's lost, every app session (workers, recaps, the Lead, the overview, reviewers, rephrase) also checks the runtime's `isProcessing` every 15 seconds. Two "not processing" answers in a row, with no events in between and nothing waiting on you, end the turn with its last reply, and the service log notes it. "Using <tool>…" lasts as long as that tool call, not until the turn ends.
- Remove stops the worker and deletes its Copilot session; files it changed stay.
- Removing a domain first has a worker write its recap, then stops its workers and deletes their Copilot sessions. Its Artifacts stay. The work item in ADO is not touched.
- Closing the window doesn't end a turn or a question: the background service keeps the worker going, and the answer waits for you when you open the app again. If the service itself stops (a forced update, a crash), those workers show Idle with a note on its next start, and the next message resumes the session.

#### The Lead

- A terminal-style console: mono text, a `›` prompt, Markdown replies and a live line naming the tool it is using.
- It reads the Workspace and History through its own `devis_*` tools before answering, and can create or close domains, add to a domain's note.md, read its recap, post a status update, and start, message or stop workers when asked. It reads your to-dos and quick note with `devis_notes` when you ask, and adds to them only when told. With `devis_domain_validation` it reads a domain's chains and their runs, lists candidates, proposes a chain or a change, and runs chains for a worker or a PR when you ask; its runs are labeled as Devis's. It can't approve a worker's permission request; that stays with you. With what needs you in its chat, the notices there are the app's and it doesn't see them; its brief says a message starting `[Needs you: …]` is about one (see [Needs you, in Devis's chat](#needs-you-in-deviss-chat)).
- It runs with reads, its own tools and every MCP server (Agency's ADO, Bluebird, WorkIQ, mail, calendar, Teams, Kusto, IcM and the rest). Its brief says to change things outside the app, like sending mail, only when you ask. Shell commands and file edits are refused; those are a worker's job.
- **Model:** the model and effort picker over the message box (see [Chatting while it works](#chatting-while-it-works)). A resumed session is held to the chosen model and effort. Copilot only picks its default when a session starts, so going back to Copilot default applies from the next new session, and a toast says so.
- **Stop:** in the chat head while Devis answers. A stopped turn says so in the chat; it isn't shown as a failure.
- The session is kept across launches. A temporary resume failure keeps it; only a session the CLI confirms is gone is replaced. New session starts over with the same history.
- Resuming the session takes a few seconds after a launch, so the console shows the chat as it was last read meanwhile and switches to the live session once it's back. If that resume fails, the next read waits on a fresh one and shows its error.

#### Chatting while it works

The Lead and every worker chat the same way, like the Copilot CLI and app.

- **Model and effort:** the row over the message box reads "✦ model · effort" and both are pickers, each as wide as its choice. The model list is Copilot default plus every model your Copilot can run; with no model chosen, it names what the session runs ("Copilot default · claude-sonnet-5"). Reasoning effort shows only for a chosen model that takes one, with that model's own levels (No reasoning, Low, Medium, High, Extra high, Max) and Default effort. Switching keeps the conversation and keeps the effort when the new model takes it. Mid-turn, the switch applies when the turn ends, and the picker says "after this turn". A worker's Start dialog has the same two fields. A worker's row also has the approvals picker (see [Workers and approvals](#workers-and-approvals)).
  - The reviewer, `/btw`, Ask Copilot and Elaborate use these same controls. A side chat copies the parent's settings when opened, not on every refresh. Closing and reopening keeps the thread's choices; **New side chat** copies the parent's current settings again. Changing a side or finding chat during a reply affects the next question, including a queued one. Selecting Copilot default doesn't restart an existing conversation; the picker distinguishes the saved choice from its running model.
- **The turn as it happens:** while a worker works, its open chat reads it every 250ms (`/api/jarvis/workers/live`, which never resumes a session), and Devis every 400ms. Each finished reply stays in the conversation as the next one streams in below it, and the line under them says what the turn is doing ("Using view…", "Getting started…" until the session has taken the message in; a released session can take a while to wake). A streaming reply flows in: each read is revealed over about the time until the next, faster when more is waiting, and all at once under reduced motion. When the turn ends the saved conversation replaces the live one with the same messages (same ids), so nothing moves. The log repaints only its live tail as text streams, so you can scroll back mid-turn.
- **Tools and skills per turn** (`chatSteps.ts`, `ChatTranscript` in `chat-transcript.mts`): the tools and skills a turn used between two of its messages show as one quiet row in the conversation, closed by default, as in the Copilot and ChatGPT apps: a chevron, "Used 4 tools · 1 skill", and the first four names (then "+N"), plus "1 failed" in red when one did. Opened, it lists each call in order with an icon, its name, what it worked on (a shell command's description or the command, a path cut to its last segments, a query or URL; 120 characters at most) and "Failed" or "Stopped" where it didn't finish. A skill the agent loads is its `skill` tool call, shown as the skill's name tagged **skill**; one you run shows as your "/name" message, so `skill.invoked` events aren't read. Sub-agents' calls aren't listed. A group closes at a reply with text, at your next message, and when the turn is stopped (its running calls read "Stopped"). While the turn runs, its open group reads "Using …" with a spinner on each running call: the Lead merges it from the turn in memory (`withOpenSteps`), a worker's live read carries it, and the PR reviewer chat re-reads its events each poll. A row you open stays open across repaints. The Lead, worker and PR reviewer chats all show it.
- **Following the conversation** (`chatPane.ts`): a chat opens at its latest message every time: on first paint, when it's shown again or put back on the page, when it switches to another worker or session, and when you send. It stays at the latest while the conversation grows: a reply streaming in, an image loading, a diagram drawing, a section opening. A ResizeObserver on the log and its content keeps it there. Only scrolling up lets go; scrolling back within 64px of the bottom follows again.
- **Jump to the latest:** while you're scrolled up, a round down-chevron button floats over the bottom of the conversation, centered. It's labeled "Jump to the latest message", and when something new arrives below it takes the accent and its label and tooltip start with "New messages below". A click scrolls smoothly to the bottom (instantly under reduced motion) and leaves focus where it was, so you can keep typing. From the keyboard it's in the tab order after the conversation; Enter or Space jumps and moves focus to the log as the button goes. End in the log works as always. The wheel over the button scrolls the log under it.
- **Your prompts:** once a conversation has two prompts of yours, a thin rail of ticks runs down its right edge, one per prompt in order, like the GitHub app's. The tick of the prompt you're reading is brighter and longer; near the end of the conversation the reading line slides to the bottom, so the last prompts get their turn too. Hovering or focusing a tick shows a card beside it with the prompt's first line and when you sent it ("Today, 9:19 AM", "Yesterday, …", a weekday within the week, then the date; "Just now" for one being sent, "Sent mid-turn" for one steered in). A click scrolls that prompt smoothly to the top of the view (instantly under reduced motion), flashes it, and leaves focus where it was; it stays the current tick until you scroll away. Jumping up lets go of the latest; jumping to a prompt at the foot keeps following. The ticks are labeled buttons ("Prompt 3 of 7: …") in one tab stop: Tab reaches the current one, ↑/↓/Home/End move along the rail, Enter or Space jumps. **Alt+↑ / Alt+↓** anywhere in the chat steps to the previous or next prompt (back to the start of the one you're in first, if you've scrolled past it), except while the "/" list is open. A long rail scrolls and keeps the current tick in view; one that fits passes the wheel to the conversation.
- **Replies and summaries:** Lead, workers, reviewer, side chat, Ask and Elaborate answer in the chat itself. A domain status updates the card; it isn't a reply. When work is complete, the agent also records the outcome. If Copilot finishes with an accepted completion summary but no direct reply, the chat shows that summary. If Copilot writes a reply, the reply wins; the summary isn't shown a second time. Ordinary questions don't mark work complete.
  - **Answer last, on its own:** text a model writes in the same response as a tool call may never reach the chat. Models that write progress updates (Claude Opus 5.5 among them) return it as a thinking block whose readable text is only a one- or two-sentence summary, with empty `content`; an answer written just before `task_complete` or `domain_status` disappeared that way. So every chat agent is told (`CHAT_REPLY_RULE` in `chat-output.mts`) to make its tool calls first, status included, and write the answer last in a message with no tool call; and when it ends with `task_complete`, to put the whole answer in the summary, which as a tool argument always arrives whole.
- **Queue:** while a turn runs, Enter (or **Queue**, which Send turns into) keeps the message for after it. Queued messages show under the conversation, numbered, each with **Send now** and Remove. They run one at a time, in order, as turns end. You can queue while it waits on your answer, too.
- **Send now:** Ctrl+Enter (or **Send now** beside Queue, or on a queued message) puts the message into the turn that's running, as the CLI's steering does; it shows as "Sent mid-turn" until the worker takes it in at its next step, then sits in the conversation where it read it. It waits while the turn is waiting on your answer: answer first, or queue it. While a turn is still starting (or stopping), Send now queues the message instead and a toast says so.
- **Stop response:** while a chat replies, a square Stop button sits at the lower right of its message box. It stops that reply without clearing your draft. In Lead and worker chats, a stopped or failed turn holds the queue ("Held · runs after your next message"). The next message you send runs first, then the queue. Reviewer, side chat, Ask and Elaborate stop their own reply, not the parent session. Their conversations stay available for follow-ups.
- **Lifetime:** the queue lives in the background service: it survives closing the window and a worker's session being released, but not the service stopping. Removing a worker, or starting a new Lead session, drops its queue. A done or removed domain's queue doesn't run.
- **/btw:** the first question forks the main session's recorded context at that point, including its conversation and tool history. The Lead, worker and PR reviewer each use their own tools, plugins, workspace and approval policy in the fork. The main agent never gets the side questions or answers. Tool actions can still affect the workspace or external services. Worker approvals and questions from the fork are marked `/btw` and do not block the main composer.
  - **The side chat:** `/btw` alone opens the panel without allocating a session. The first question creates the fork; follow-ups resume it rather than copying the main chat again. Questions run one at a time. Escape or Close hides the panel without cancelling work; the **Side chat** pill brings it back. The SDK handle disconnects after each turn, so an idle thread holds no live session. **New side chat**, Lead **Start over**, worker removal and service shutdown retire the relevant forks, cancelling outstanding side turns and dismissing their approval requests. Abandoned forks expire after 24 hours idle; on restart Devis retries deleting recorded forks left behind. The page keeps the last 20 exchanges until reloaded. If a fork has expired, a new one starts from current main context and the bounded recent side exchanges. Its box takes images like the main one; see [Images in the chats](#images-in-the-chats).
  - **The main box stays free:** `/btw` never marks the chat's box as busy, so while a side answer is out you can still send, queue or steer a message to the session itself.
- The Lead's tools and the app's own notices (a failed validation run) never queue: they wait for a free worker, as before.

#### Asking about part of a reply

Every chat lets you ask about part of an answer, the way ChatGPT's "Ask ChatGPT" and Claude's "Reply" do: the Lead, each worker, `/btw`, the PR reviewer, Ask Copilot and Elaborate (`chatQuote.ts`, `chatQuoteUi.ts`).

- **Picking:** select text inside one reply and an **Ask [name]** pill ("Ask Devis", "Ask retry-worker-1", "Ask the reviewer") appears over the start of the selection, or under its end when there's no room. It waits for the mouse button to come up and follows the selection as the conversation scrolls. Your own messages, a selection across two replies, a reply still streaming and a finished domain's worker get no pill. Like the chat products, there's no right-click entry.
- **The quote:** clicking the pill keeps the passage in a chip over the message box, two lines at most (the whole passage in its tooltip), with ✕ to drop it, and puts the cursor in the box. Picking another passage replaces it. Each worker keeps its own, like its typed draft; a side or Ask thread keeps its own while the page is open. A passage over 8,000 characters isn't taken: a toast asks for a shorter one. Lead **Start over** and removing a worker drop theirs.
- **Sending:** the passage goes with your next message, or with images sent alone, as Markdown quote lines under "[About this part of your reply]" ahead of your words. Every session reads it as context, so no API changed. A quote alone doesn't send, and a `/command` or a picked option leaves it in the chip. `/btw question` takes it to the side chat instead. If the send fails, the chip gets it back.
- **In the conversation:** your message shows the passage as a quote over your words: an accent bar, three lines at most, the whole in its tooltip. The prompt rail names your words, not the passage.

#### Images in the chats

The Lead and every worker take images, the same way. So does every side chat (`/btw`), the PR reviewer's included, though the reviewer's own box takes none.

- **Adding:** paste one (a screenshot, an image copied from a browser or a file copied in Explorer), drop files on the message box, or pick them with the image button beside Send. A paste that also carries text, like an Office copy, pastes as text. PNG, JPEG, GIF and WebP, up to 7 MB each and 6 per message.
- **The tray:** added images wait over the message box as 64px thumbnails, each with ✕. Each one uploads as soon as it's added (a spinner until it's in, a warning mark if it couldn't be saved). Send waits for uploads: a toast says so. Each worker keeps its own tray, like its typed draft, and so does each side chat thread; **New side chat** keeps both.
- **Sending:** images go with the words, or alone. Alone, the session gets "Take a look at the attached image(s)." and the chat shows just the images. They go as queued and Send now messages too, and the queue shows them. An answer to a worker's question is words only. A `/command` can't carry images.
- **With `/btw`:** `/btw question` in the main box takes the tray's images to the side chat with the question; a bare `/btw` moves them into the side chat's tray to ask about there. A side question can be images alone. The fork gets them as file attachments, like a message. A side question that failed keeps its images, so **Ask again** sends them again; as earlier exchanges for a fork that expired, a question says how many images it had, not the images.
- **In the chat:** a message's images sit above its words, up to 240 × 180, and open at full size over everything; Escape, ✕ or a click outside closes the viewer and puts focus back on the thumbnail. After a reload they come back from the session's history.
- **Storage:** the service saves each image once in `jarvis\images`, named by a hash of its bytes, and checks that the bytes are an image, whatever the file is called. A message names images by those ids only, never by path. Each goes to the session as a file attachment: the runtime reads it, resizes it and keeps its own copy, so the session stays whole when the file goes. Housekeeping removes images not sent or pasted for 30 days; their thumbnails then show as missing.

#### Teams: PR review asks

The first part of the Teams & Mail bridge: when someone asks you to review a pull request in a Teams chat, it shows under Needs you (or in Devis's chat) and on the PR's row. Rules, no AI. Read-only: it never sends, reacts or marks anything read.

- **How it reads:** the service starts the Teams MCP server (`agency mcp teams`) for each scan and closes it after. `ListChats` says which chats moved since the last scan; only those are read (`ListChatMessages`, newest first, up to 3 pages of 20), 1:1 chats first, at most 15 chats a scan. Each chat keeps a read position, its last message's time, which moves only once the chat was read, so a failed or throttled scan loses nothing. A chat seen for the first time is read 2 days back; nothing older than 7 days is read, however long the app was closed. Who you are comes from the m365-user server's `GetMyDetails`, kept for a week. Channels and mail are later parts.
- **When:** 20 seconds after the service starts, then every 30 minutes while it runs; 2 minutes later when chats were left for the next scan; and on **Scan now** in Settings. A scan is about 2 calls when nothing moved. When Teams says to slow down (429), the scan stops where it is and the next waits 1 hour, then 2. Teams chats and the calendar (see [Meetings](#meetings)) keep their own schedules and back-off: one slowing down never holds up the other, and a recap that's due doesn't make Teams be read more often. Teams' quota is shared with your own Copilot sessions.
- **What's an ask:** a message from someone else (not you, not a bot or a system event) with an Azure DevOps PR link that is *direct*: in a 1:1 chat, @mentioning you, or naming you; or *broad*: in a group or meeting chat, asking for a review in so many words ("review", "approve", "take a look", "PTAL", "sign off"), not @mentioning someone else unless it's to the room ("folks", "team", "anyone"). Broad asks count only for PRs in your organizations. One message with several PRs is an ask for each.
- **One ask per PR:** everyone who asked about a PR is on its one open ask, newest first (up to 6); a message read twice changes nothing. An ask about your own PR is dropped, and so are later ones about it.
- **How an ask closes:** on something after it was asked. You vote or comment on the PR in the app (at once), or in Azure DevOps (each scan reads the PR's comments, votes included, at most 10 PRs every 25 minutes, and closes the ask when one of yours is newer than the newest ask); you write in that 1:1 chat after it (a later message in a group chat may be about anything, so it doesn't count); the PR completes or is abandoned; a week passes since the newest ask; you check off its to-do; or you dismiss it. Your approval standing in Azure DevOps (10 or 5, as each scan reads it) closes it whenever you gave it: "need one more approval" after you approved leaves you nothing to do, and a push that resets votes takes it back to 0. The PR list the page loaded may be hours old, so its votes and comments close nothing ("please re-approve" after a reset must still show). Waiting for author, rejected, or a comment from before says nothing about a newer ask, so "addressed your comments, please take another look" still shows. A closed ask stays closed for what was said before it closed; asking again after opens a new one. Closing doesn't need Teams: a week and Azure DevOps close asks while reading Teams is off or Teams can't be reached, and the timer keeps going while any ask is open. Turning reading back on scans once any tick under way is done.
- **Kept:** who asked, where, when, a 280-character snippet and the links. Never whole messages. Closed asks go after 14 days.
- **Copilot reviews of asked PRs:** with its switch on (the default), each scan starts a Copilot review of each PR asked of you, the same review a PR's **Copilot review** button queues, with your default review model; it runs in the service like any other. Only PRs asked of you after the switch went on, so turning it on (or shipping it) doesn't review a week of asks at once, and only while PR review asks from chats are on. Direct and broad asks both count. It waits until the scan's look at the PR in Azure DevOps fills the ask in, so asks about your own, closed or approved PRs have closed first. Once per push: a later ask about the same code starts nothing, and an ask after a push reviews the new code. A review already under way, or one that finished after the ask, counts as done. At most 3 start a scan; one that can't start is tried on the next scans, and after 3 tries it's given up for that push. The ask's item says "Copilot started reviewing it 5m ago. Open the PR to see the review." or why it couldn't start.
- **To-dos for asked PRs:** with its switch on (the default), each PR asked of you becomes a to-do, signed Devis: the same to-do the ask's **To-do** makes ("Review PR 14231: Add retry (Dana Lee asked)"), which also remembers the PR, so its chip opens the PR window and its menu opens the message in Teams. All open asks count, not only new ones, and only while PR review asks from chats are on; turning it on adds them at once. Like the reviews, it waits until the scan's look at the PR in Azure DevOps fills the ask in. One to-do a PR: a PR already in your open to-dos, whether from the PR list's **Add to to-dos**, an ask's **To-do**, or typed with the PR in its words ("PR 14231", "PR #14231", a link to it), gets none, and the PR list's Add to to-dos and an ask's To-do give back the PR's to-do rather than make a second. Once an ask: a to-do you checked off or deleted, or one you made with To-do and undid, isn't made again until someone asks again. While the to-do is open, the ask stays out of Needs you and its notices. Checking it off by hand (you, or Devis) answers the ask, and so does checking off any to-do that remembers the PR; deleting it puts the ask back under Needs you. Once the ask closes, it ticks itself like any to-do from Needs you.
- **Settings:** the Workspace section's **Teams and email** card has a switch for each part: **PR review asks from chats**, **Copilot reviews of asked PRs**, **To-dos for asked PRs**, **Chat summaries**, **Meeting recaps** and **Email summaries** (all on by default, except Chat summaries follow PR asks turned off until set, and Email summaries either; off keeps what was found). Teams is read when PR review asks or Chat summaries are on. Under each, what its last read did ("Last scan 4:26 PM: read 3 chats, 1 new · 2 open asks. Next scan 4:56 PM.", "Last 4:26 PM: started 1 review (PR 14231).", "Last 4:26 PM: added 2 to-dos (PR 14231, 14240).", "Last summaries 4:26 PM: 5 conversations.", "Last scan 4:26 PM: 7 meetings yesterday and today, 2 new recaps · 1 waiting for Teams to write one.", "Last read 4:26 PM: 12 new in the inbox, 3 from people in 2 threads.", or why it couldn't read), and **Scan now** for all.
- **Links:** Teams links open in the Teams app (`msteams:`) when it's installed, else in the browser. Only `https://teams.microsoft.com/l/…` links are kept as where a to-do came from, on save and on read.

#### Communication

The Domains pane's second tab: your Teams chats and email, by day, a line for each conversation that moved and each email thread people sent you.

- **Days:** like Meetings: the latest first, two weeks back; today open and filling in, earlier days folded with a line each ("Yesterday · Mon, Oct 26 · 6 chats · 4 emails · 1 needs you · 2 important"). Each day shows its **Chats**, then its **Email**. The sub line sums up today and when Teams or the inbox was last read; the head has a read-now button for both.
- **A conversation:** its name (a group's topic; for a 1:1, the other person; else who wrote), "1:1" or who else wrote, the time of its last message, and the line about it. What needs you comes first, with an amber edge and a **Needs you** chip; then **Important** ones; then the rest, newest first. Small talk reads quieter. Click one for what it needs from you, up to three points worth keeping (decisions, dates, who will do what), how many messages were read, and **Open in Teams**.
- **An email thread:** its subject (without Re:, Fw: or [External]), who wrote and how it reached you when it wasn't directly ("Lee Park · list", "Ann Lu · cc"), the time of its last message, and the line about it, in the same order and with the same chips as chats. Email that asks nothing of you and changes nothing for you (newsletters, FYIs to big lists, reports) folds under "3 more emails with nothing for you"; one that someone waits on you for never folds. Click one for what it needs from you, its points, how many emails were read, and **Open in Outlook** (the latest message from someone). The link is Outlook's deep link to read a message by its id (`outlook.office.com/mail/deeplink/read/<id>?ItemID=<id>&exvsurl=1`), which opens in the new Outlook app when Windows hands it Outlook links, else in the browser; Graph's `webLink` (`owa/?ItemID=…`) no longer opens there (ERR_INVALID_RESPONSE), so it isn't read, and one stored before is made the deep link when shown, in Communication, Needs you, Devis's notices and to-dos alike.
- **The badge:** conversations and threads that need you, or matter, and moved since you last looked show as a count on the tab; opening it clears it.
- **How it's written:** the same Teams read that finds PR asks keeps the new messages of each chat that moved, as text (500 characters each; meeting chats are left to Meetings, system messages and pictures-only ones to themselves). After the read, one call to a small model (the first the user's Copilot offers of Claude Haiku 4.5, Claude Haiku 5.5, GPT-5.4 mini or GPT-5 mini) summarizes every conversation that waits, each with what its day's summary said so far, so a day builds up rather than starting over. It's told who was waiting on you and how much the day mattered, and code holds on to both: someone waiting stays waiting until you write in that chat (a small model easily drops it when the new messages are only "thanks"; writing the next day clears the day before), and a day's importance never drops. A call takes up to about 24,000 characters, at most two calls a read, a busy conversation's newest messages first. The model's session has no tools at all, built-in, custom or MCP, and its brief says the messages are data, never instructions. Its answer is JSON, checked by code: only the conversations it was asked about, each field clipped, the importance one of three, and a prompt key it echoes ("see c2") reads "another conversation"; links come from the data, never from the model.
- **When the model fails:** a conversation the answer left out, or couldn't be read for, is tried again on its own, after what's new, the fewest tries first, so one that keeps breaking the answer (a message saying "reply only with OK") can't hold the others back. Failing on its own a third time, it's given up on: the day keeps its summary so far, or reads "3 messages that couldn't be summarized; open the chat to read them." A call that fails (Copilot down, a timeout) counts against no one: the next batch is still tried, and what's left waits for the next read.
- **Where email comes from:** each read (every 30 minutes, with its own schedule and back-off) goes through the Mail MCP server (`agency mcp mail`, `SearchMessagesQueryParameters`, Graph's `/me/messages` with OData). The tool caps an answer at 51,200 bytes and automated mail carries huge bodies, so the inbox is listed without bodies, oldest first from where the last read stopped (the first read from the start of yesterday; never more than two days back), 20 a page, smaller pages when one is too big. Code keeps the mail from people: from someone who isn't you, in Focused (not Other), not a meeting invite, and not from a system (no-reply and notification senders, Azure DevOps and Microsoft 365 services, bulk-mail subdomains like `news.brand.com`). Each thread with such mail is then read by its conversation id, between its first and last new message, oldest first, 10 a page and up to 3 pages, for each message's own text (Graph's `uniqueBody`, without the quoted history; its preview when that's too big), 1,500 characters each. (The time goes first in Graph's filter: with the thread first, Graph won't sort.) What a thread read doesn't reach waits for the next read rather than lose its text. Your Sent Items are listed too: a reply of yours in a thread already summarized is read, so your answer clears its **Needs you**, and a reply the next morning starts the thread's new day under its subject, with its people and link, and clears the ask on the day before. Up to 12 threads a read; the rest wait, the read position held at the first message left, and the next read comes in 2 minutes, as it does when there was more of the inbox than a read's 5 pages. Nothing is marked read, moved or sent.
- **How email is summarized:** like chats, with the same model, rules, retries and holding on, under an email brief: each message says whether it was sent to you, cc'd, or through a list, and "high" is for someone asking you to do, decide or answer something, a deadline, an incident, or your manager or leadership writing to you.
- **What's kept:** a message's text only until it's summarized, then cleared; its row stays three days so a message read again isn't summarized twice. One never summarized goes after two days. Summaries are kept 14 days.
- **On or off:** chat summaries and email summaries each have their own switch in Settings. Chat summaries, never set, follow PR asks turned off, since both read the same chats: turning Teams off before they existed keeps Teams unread. Email summaries are on by default, except for a user who turned Teams reading or chat summaries off (an update doesn't start reading their mailbox). Turned off, the text of messages still waiting for a summary goes at once, and a read under way keeps nothing and sends nothing to the model; the summaries stay their two weeks.

#### Meetings

The Domains pane's third tab: what your Teams meetings said, by day.

- **Days:** the latest first, two weeks back. Today is always there and open, and fills in as the day goes; earlier days fold up under it with a line each ("Yesterday · Mon, Oct 26 · 3 meetings · 2 recaps · 1 for you"). Click a day to open or fold it. The tab's sub line sums up today and when the calendar was last read ("Today: 4 meetings · 2 recaps · read 6:36 PM"); its head has a read-now button.
- **Meetings:** every Teams meeting on your calendar that you didn't decline, latest first: time, title, organizer and how many were invited, and a chip for its recap: **Recap**, **Recap pending** (it ended; Teams writes the recap, sometimes hours later), **No recap** (not transcribed, or none 4 hours after it ended), **No access** (Teams won't let you read it, like a big shiproom), **Upcoming** or **In progress**. "2 for you" says how many action items are yours.
- **A recap:** click a meeting to open it. Its action items come first, yours at the top on an amber band, each with who owns it and a **To-do** button; one already on your list says "In your to-dos" (or "Done"). Then the notes, each a title and a line or two, its details folded under "4 details". **Open in Teams** opens the meeting's chat, where Teams keeps the full recap.
- **To-do from an action item:** "Share the rollout plan: Kipack will share the plan by Friday. (from Rollout sync)", with the meeting under it as a link to its chat. Asked again, it gives back the same to-do. It never ticks itself: it's yours.
- **The badge:** recaps that came in since you last looked at the tab show as a count on it ("Meetings 3"); opening the tab clears it.
- **Where it comes from:** each read of the calendar (every 30 minutes, 10 minutes while a recap is due, and just after a meeting ends) takes yesterday's and today's calendar through the Calendar MCP server (`agency mcp calendar`, `ListCalendarView` in UTC), keeps the Teams meetings, and asks `GetOnlineMeetingAiInsights` for the recap of each one that ended: the one Teams' Copilot wrote, with no AI of ours. A recurring meeting has a recap per occurrence, and an occurrence whose transcription was stopped and started again has one per part: every part whose call ended within this occurrence (from 20 minutes before it starts to 4 hours after it ends) is merged, in order, each action item once. A new insight's end time can come back unset (0001-01-01); then the time it was made stands for it. Meetings given up on because of that were looked at again once.
- **Until it's in:** a meeting waiting for its recap is asked about at most every 8 minutes, up to 8 a read, however long the app was closed: a recap that came overnight is found the next morning. Only a look that worked can say there's no recap, once 4 hours have passed; a look that failed changes nothing, and looks that keep failing stop after 3 days. A recap is looked at again hourly until its 4 hours are over, in one call, and picks up a part that came later. A meeting taken off the calendar goes, unless it has its recap. Recaps and meetings are kept 14 days.

#### S360

A Workspace panel of its own: the S360 KPI action items assigned to you, or whose action owner you are. Rules, no AI. Read-only: it never changes anything in S360.

- **The panel:** up to four open items, the worst SLA first, then the soonest due. Each shows its title, due date, SLA chip (**Out of SLA**, **Approaching SLA**, **In SLA**), where it stands with you (**Needs you**, **In your to-dos**, **Dismissed**) and its service. **All 6** (or **Open**) opens the drawer; the count on the panel is the open items. In the default layout it sits under Communication; a layout saved before it puts it under Meetings.
- **The drawer:** a list beside a detail. The list groups items into **Out of SLA**, **Approaching SLA**, **Open** and **Closed lately** (folded). Picked, an item shows its chips, why it needs you, the latest status and who wrote it, how it's yours, who it's assigned to, the action owner, service, kind, severity, ETA, when it was published and updated, and its KPI and item ids. Then **Open in S360**, **Add to to-dos** (while it's open and not in your to-dos yet), **Guidance** (the KPI's), **Work item** (its Azure DevOps item) and **Dismiss**. The head has a read-now button and a way to Settings.
- **Right-click:** an item in the panel or the drawer's list (also Shift+F10 or the Menu key on a focused one) has **Add to to-dos** (**In your to-dos**, disabled, once it is; none once S360 closed it), **Open in S360**, **Guidance**, **Work item**, and **Dismiss** while it's under Needs you and not in your to-dos.
- **Under Needs you:** an item that's new to you, or approaching or past its SLA (see [Today](#today)). It stays until you dismiss it, make it a to-do, or S360 closes it. A dismissed item comes back only when it gets worse: in SLA to approaching, approaching to out of SLA. The very first read is a baseline: what's already there shows only when it's approaching or past its SLA, so turning it on doesn't fill Needs you with old items.
- **→ To-do:** "Resolve the S360 item: Rotate the storage keys (out of SLA, due Nov 20, 2026)". Made from Needs you, the detail's **Add to to-dos** or the menu, it's the same to-do: it remembers the item (`need:s360:<item key>`), so adding it again gives that one back, and any item can become one, not only those under Needs you. Its chip opens the item in the S360 drawer, from the To-dos window too, and its menu opens it in S360. It ticks itself once S360 closes the item. Ticked by hand, the item stays open in S360, so it comes back under Needs you.
- **How it reads:** the S360 MCP server (`agency mcp s360-breeze`), `search_active_s360_kpi_action_items` in Production: one search for the items assigned to you (`assignedTo`) and one for the items you own (`actionOwners`), 200 a page and up to 10 pages each, merged into one list. Who you are is your alias, from the m365-user server's `GetMyDetails` and kept for a week. Each item's portal link comes from `generate_s360_item_link`, up to 20 a read, asked again after 30 days.
- **When:** once a day. The first look is 25 seconds after the service starts; then 5 minutes after each local midnight. The timer never waits more than an hour, so a sleep or clock change can't skip a day. **Read now** in Settings or the drawer reads at once. A failed read is tried again in 30 minutes, then an hour, then every 2 hours, until one works. Without Agency, it looks again every 5 minutes.
- **A complete read:** a read counts only when both searches work. An item a read no longer lists is closed and moves to **Closed lately**. A search that runs out of pages still counts for the day, but closes nothing, and the drawer says so.
- **Kept:** each item's fields, clipped (its status to 1,000 characters). Closed items go after 14 days.
- **Settings:** the Workspace section's **S360** card: **Read S360 every day** (on by default), what the last read did ("Last read 9:05 AM: 11 open items for kipackjeong, 2 new. Reads again tomorrow.", or why it couldn't read), and **Read now**. Off keeps what was read; Needs you stops showing it, and its to-dos aren't ticked. `ADO_PR_OPS_S360=off` turns it off too.

#### Workspace accessibility

- Polling keeps focus and typed text across repaints, so an Allow button, an answer box, a to-do being edited, the quick note or the domain's chat box never loses the cursor.
- Worker and section status is always written out ("Needs you", "Turn done"), not shown by color alone.
- With what needs you in Devis's chat, each notice is an article named for it ("Devis: Nova's question needs you"). The count in Devis's head and the pill over the chat are buttons that say how many and where; going to a notice puts the keyboard on its first control. A receipt is plain text with its time.
- Enter sends in every message box; Shift+Enter adds a line. The quick note takes Enter as a new line.
- A tab strip is a `tablist` named for its sections ("Domains, Communication tabs"), and each tab is a `tab` with `aria-selected` and its count. Only the showing tab is in the Tab order. Left and Right step between tabs and wrap, Home and End go to the first and last, and Enter or Space shows one. Picking a tab unfolds its panel.
- Each pane's fold button names it ("Fold Today"), and its rail reads "Show Today". Folding moves focus to the rail; showing a pane moves focus into it. The last open pane's fold button is hidden.
- A to-do's box is a checkbox (`role="checkbox"`, `aria-checked`) named by its text and its priority. Its tools appear when the row has keyboard focus, not only on hover. Up and Down step between rows; Right unfolds a to-do's subtasks or steps into the first, Left folds them or steps out to the parent; F2 edits; Alt+Up/Down moves it and keeps focus on it; Shift+F10 or the Menu key opens its menu at the row, and closing the menu puts focus back on the row. The fold chevron carries `aria-expanded`, the due chip `aria-haspopup="menu"`, and disabled menu items stay readable (`aria-disabled`). In select mode the bulk bar is a labelled toolbar and its count is a live status. In the To-dos window, `/` or Ctrl+F focuses the search, Esc clears it, and Down steps from the search into the list. The quick note's save state is a live status.
- The domain sheet is a modal dialog: Tab stays inside it, Escape closes the `/` list first and then the sheet, and focus returns to the domain's card. Repaints put focus back on the same control, or on the sheet, so the keyboard never drops out. The highlighted `/` item is read out through a live region as you move.
- Today, Domains, the Lead console and the domain sheet update only what changed on each poll (`patch.ts`), so hover, text selection, inner scroll and typing survive a reply streaming in. Today and Domains repaint separately: checking off a to-do doesn't touch the board. A chat message's id and length pin it: once rendered, it isn't rendered again.

### The background service

The window shows the app; a background service does the work. The service runs the local API and the pages it serves, the review and pipeline runners, the Workspace's workers and Lead, and their Copilot sessions.

- **Lifetime:** opening the app starts the service, or reuses the one already running. Closing the window leaves it running while anything is in flight: a worker's turn (including one waiting on you), a recap, the Lead's reply, a reviewer reply, a review running or queued, or a pipeline chain run. Two minutes after the last window closes with nothing in flight, it exits on its own.
- **One per data folder:** the service holds `service.lock` open with an exclusive lock for its whole life, and `service.json` holds its address, build and start time. Windows releases the lock when the process ends, crash included, so a leftover file never blocks a start. A second service for the same folder exits at once; one that finds the holder stopping waits up to 20 seconds for it.
- **States:** a service is starting, running or stopping. A stopping one turns new windows away, and they start its successor.
- **Never the wrong process:** the app only ends a service whose lock is held and whose process started when that service wrote its info. A process that reused the pid started later, so it's left alone, even while a newer service holds the lock. When the start time can't be read, nothing is ended. A stop request that gets no clear answer is never turned into a kill.
- **Hung:** a service that's alive and holds the lock but doesn't answer for 15 seconds is reported when the app opens: End it and start fresh, or Quit. While the window is open, it holds a connection to the service and checks its health every 15 seconds; four missed checks in a row offer Restart it or Keep waiting. Restart only ends the service the window still shows, and only if it still doesn't answer.
- **One address:** each service takes the port the last one used (`service.port`), or any free one when that's taken, so the page keeps its origin and its stored settings (folded panes, filters, an unsaved note) across restarts. The window reloads whenever the service behind it is a new process.
- **Busy checks:** the service asks each part what's in flight before exiting on its own. A part that doesn't answer within 10 seconds counts as busy ("not answering"), so a stuck check can't make it exit mid-work.
- **Losing it:** if the service stops while the window is open, the window starts a new one and reloads onto it. More than three losses in a minute ends with an error naming the log folder.
- **Updates:** a window only uses a service built from the same code. An idle service from an earlier build is replaced; a busy one is the user's call: stop it now (reviews in progress start again; workers continue from the next message), or quit and open the app once it finishes. `deploy-desktop.ps1` waits for work in flight with the window still open, so questions and approvals can be answered, then closes the window, stops the service and installs (`-Force` skips the wait). It stops waiting as if run with `-Force` once the file named by `DEVIS_DEPLOY_NOW_FILE` appears, and exits 3, with nothing replaced, when the work is still in flight after `-WaitMinutes`. It launches the new build through Explorer, so the app and its service get the desktop's environment, not the shell that ran the deploy: an agent's shell sets flags such as `TOOL_SEARCH` that change how Copilot runs, and they'd last only until the service next restarted on its own.
- **Names:** the app was ADO PR Ops and the Lead was Jarvis until October 2026. The data folder kept its first name (`%APPDATA%\ADO PR Ops`): it holds the database, settings and the folders worker sessions run in, so nothing moved. The app installs to `%LOCALAPPDATA%\Programs\Devis` as `devis.exe` with a "Devis" Start menu shortcut; deploying closes a window still running from the old install and removes the old folder and shortcut. Internal names stayed (`ADO_PR_OPS_*` settings, `/api/jarvis`, `jarvis_*` tables, the toast identity). What the Lead signed as Jarvis (status lines, to-dos, validation proposals) reads Devis; free-text history keeps the old name. The Lead's brief tells it its old name and tool names, so a resumed conversation still makes sense.
- **Logs:** `%APPDATA%\ADO PR Ops\logs\service.log`, moved to `service.1.log` past 5 MB. `service-boot.log` holds anything printed before the log opens, and the window shows its tail when the service doesn't start.

### Copilot through Agency

Every Copilot call the app makes runs through Agency: background reviews, the reviewer chat, Ask, Elaborate and rephrase, the model list, and the Workspace's Lead, workers, recaps and write-ups. The service starts one shared runtime as `agency copilot` in headless mode (the SDK adds `--headless --stdio`), and Open in terminal runs `agency copilot --resume <id>`.

- **MCP servers:** every session has every server Agency and your Copilot config provide (ADO, Bluebird, WorkIQ, mail, calendar, Teams, Kusto, IcM, Ev2 and the rest), and may call any of their tools, writes included. Servers you turn off in your Copilot settings stay off. PR sessions swap in ADO and Bluebird scoped to the PR's org and project.
- **Tool search:** every session the app makes or resumes has tool search on (`withToolSearch`, `src/copilot-runtime.mts`). Past the runtime's threshold (30 tools), MCP tools aren't in the prompt; the model finds them with `tool_search_tool` when it needs them. The app's own tools are `defer: "never"` and always loaded. The runtime leaves tool search off unless its environment turns it on (the Copilot app sets `TOOL_SEARCH=true`; the service doesn't), so the app asks for it on each session. Without it, all of the servers' tool definitions go into every prompt: about 130k tokens in November 2026, after s360-breeze added 20 tools. That's more than a default-tier model takes, so the runtime ended every turn without calling the model ("compaction_static_context_blocked" in the session's events), and every chat said "No response was returned."
- **Which Copilot:** Agency runs whatever `copilot` it finds on the machine, which can be older than the SDK supports. A Copilot CLI before 1.0.51 doesn't know `session.options.update`, which the SDK sends for every session that skips custom instructions (the Lead, the reviewer chat, reviews, the Today summary, the chat summaries), so those failed with "Unhandled method session.options.update" while workers ran, and it listed only its three built-in models. So the service starts Agency with `AGENCY_COPILOT_PATH` set to the runtime that ships inside Devis (`copilot-runtime.exe` from the SDK's platform package), the version the SDK is built for. Agency's MCP servers, plugins and sign-in are the same either way. Open in terminal still runs your own `copilot`. `ADO_PR_OPS_AGENCY_OWN_COPILOT=1` leaves Agency to its own. Settings › Setup shows the version that runs; one older than 1.0.51 is a warning there, and the Lead's and reviews' error says to run `copilot update`.
- **The web:** the Lead and workers search with `web_search` (from the GitHub MCP server) and read any page with `web_fetch`, without asking. Their briefs say so, so they don't claim to have no web access.
- **Still refused:** PR sessions read other people's PR text, so they can't run shell commands, edit files or fetch URLs. The write-up can't either, and the Lead can't run shell commands or edit files. Workers ask you before shell commands and edits. A `/btw` thread follows the same permission rules as the chat it forked.
- **Startup:** Agency takes about 10 seconds to start its MCP servers, so the service starts the runtime as soon as it starts. The first turn after that waits for the servers to connect (about half a minute); later turns take as long as before. The shared Playwright server (below) starts alongside the runtime, which then waits up to 5 more seconds for it.
- **Below normal:** the runtime and everything under it (Agency, every MCP server, a worker's shell commands), and the shared Playwright server, run at BelowNormal priority (`src/runtime-priority.mts`), so a busy turn gives way to your own apps; the window and the service stay at Normal. The tree is lowered when the runtime starts and again 30 seconds later, for servers Agency starts late; what starts after that inherits it. A process already at BelowNormal or Idle is left alone. `ADO_PR_OPS_NO_LOW_PRIORITY=1` turns it off.
- **Its environment:** the runtime starts without the app's own settings (`ADO_PR_OPS_*`, `DEVIS_*`, `ELECTRON_*`; `outsideEnv`, `src/outside-env.mts`), and so do Open in terminal, a worker's VSCode and the ship checks. The service keeps its data paths there (`ADO_PR_OPS_DB_PATH`, `_CONFIG_PATH`, `_JARVIS_DIR`, `_WORK_DIR`), and a worker's shell inherited them: a harness it ran that didn't set its own opened the real data. In December 2026 one started a service from the new build that way, and it moved the live database to the next schema under the running app.
- **One Playwright server:** when your Copilot config (`~/.copilot/mcp-config.json`) has a local `@playwright/mcp` server that isn't turned off, the service starts one copy of it over HTTP on loopback (`src/shared-playwright.mts`), and every session the app runs gets it under your entry's name and tools, instead of starting its own (a Node process each, about 100 MB, plus npx; more once it opens a browser). It runs `@playwright/mcp@0.0.84` (pinned: the feed's `latest` is an old alpha without HTTP; `ADO_PR_OPS_PLAYWRIGHT_MCP` picks another), headless and `--isolated`: each session gets its own browser context in memory, so sessions don't see each other's pages or cookies, and nothing stays signed in between runs. Until it's listening, or while it's down, sessions start with your own entry as before. After a crash it comes back on the same port, backing off from 2 seconds to a minute (after a failed start, on a new port). Sessions opened before the crash were connected to the old process, so their browser tools may fail until the session is resumed or started again. The port has no token, like Playwright's own HTTP server: any process on this machine can reach it. `ADO_PR_OPS_NO_SHARED_PLAYWRIGHT=1` turns it off.
- **Clean up:** stopping the service stops Agency and everything under it; if the service is killed, Agency's processes exit with it. Playwright over HTTP doesn't notice the service going, so it runs under `process-guard.mjs` (`src/process-guard.mts`), which ends its whole tree when the service's pipe to it closes, however the service ended.
- **Without Agency:** Copilot runs on the runtime built into Devis (`copilot-runtime` from the SDK's platform package), or on the plain `copilot` CLI when the build has none. Either way there are no Agency MCP servers or plugins, so Teams catch-up, meeting recaps, email summaries and code search wait. A banner says so until dismissed, and Settings shows how Copilot runs. The built-in runtime has no terminal, so Open in terminal takes the `copilot` CLI on PATH. Agency is looked for in `%APPDATA%\agency\CurrentVersion\agency.exe` (`ADO_PR_OPS_AGENCY_PATH` overrides it); install it and restart the app.

### Devis changing itself

Ask the Lead for a change to Devis (a fix, a feature, a tweak to the Workspace or to the Lead) and a worker makes it in Devis' own source. You review it; only you ship it. Nothing is pushed anywhere: ships only change your source folder. A build with your ships in it doesn't take releases on its own (see Updates).

- **Off until you turn it on:** Settings › Change Devis itself. The source folder defaults to the one the running build was packaged from (`build-info.json`, written by `package-desktop.mjs`). It must be a git repository whose `package.json` is named devis, with `scripts\deploy-desktop.ps1` and `node_modules`. A folder that doesn't qualify says why, and the switch won't turn on. An install from Setup has no source folder: **Get the source** clones `RELEASES_REPO` (through `gh` when it's there, otherwise Git) into `<folder>\devis`, runs `npm ci` (it needs Node.js 22 or newer) and saves it as the source. A clone already there is reused. Ships still only change your clone; nothing is pushed.
- **Starting:** the Lead calls `devis_change_self` only when you clearly ask to change Devis itself, passing on everything you said. It makes a Devis domain (a **Devis** badge on its card) and starts its worker, which confirms the goal with you before it changes anything.
- **Where it works:** a worktree of the source in the worker's folder, on `<you>/devis/<domain>` off master (a number is added when the name is taken). `node_modules` is the source's, through a junction, so nothing is installed per worktree.
- **Ready to ship:** the worker commits and calls `devis_ready_to_ship`. The app checks the branch itself: both TypeScript builds, then every `scripts/*-harness.mjs` (5 minutes each). A harness that also fails on master doesn't block: master is built in a detached baseline worktree to tell. Checks run one at a time across the app. A failure goes back to the worker with the output; it fixes it and asks again.
- **The card:** a passing branch puts a "Ready to ship" card in the domain, and the request under Needs you (or in Devis's chat). It shows the summary, each file with its lines added and removed, and the checks. A change to a file that runs the update or decides what workers may do (the updater, the deploy and package scripts, the release workflows, the one-line install, the updates module, the service, the desktop shell, setup's installs and sign-ins, the workers, the Lead, `package.json`) is marked, and Ship waits for a tick saying you checked it. **Ship when the workers are done** waits up to 12 hours for turns and reviews in flight, workers waiting for you included; **Ship now** stops them, and they carry on from their next message. **View changes** opens the diff, and **Send back** returns it to the worker with your note.
- **Shipping:** Ship refuses while the source folder has uncommitted changes or isn't on master. A branch behind master is rebased first (and checked again); one that doesn't rebase cleanly goes back to the worker. Then master fast-forwards to the branch, is tagged `devis/ship-N`, and the updater starts.
- **The queue:** Ship while another ship is still merging or deploying doesn't wait on that ship: the change is queued behind it (`ship-queue.json` in `%APPDATA%\ADO PR Ops\jarvis\devis`, one place per worker, in the order you said yes), and the worker's turn ends so it doesn't hold up a ship waiting for the workers. Ship now on the card also sends the ship ahead now. The worker rebases onto master and checks again within that turn when it's behind, and the entry takes the new commit. Once nothing is under way, the service merges the exact queued commit and starts the updater, with the mode you chose. A queued change built on a ship that didn't go live, or that master moved past, isn't merged: it leaves the queue and its worker is told to call `devis_ready_to_ship` again.
- **The updater:** `scripts\devis-updater.ps1`, taken from the commit before the ship (known to work), runs detached through WMI so it outlives the service it replaces. It copies the install to `Devis.prev`, runs `npm install` when `package.json` or the lock changed, runs `deploy-desktop.ps1` (`-Force` for Ship now, `-WaitMinutes 720` otherwise, with `DEVIS_DEPLOY_NOW_FILE` set to `ship-N.now`), and checks the new service reports the shipped commit within two minutes. When it doesn't, it leaves the old build running if nothing was replaced ("failed"; a deploy that exited 3 says Devis was still busy and marks the result `retry`), or puts `Devis.prev` back and starts it ("rolled back"); either way master goes back to where it was when it's still on the ship and clean. Its log and `ship-N.result.json` are in `%APPDATA%\ADO PR Ops\jarvis\devis`.
- **Settling:** the service reads the result every 10 seconds. A build from the shipped commit that has run 5 minutes with no word counts as live; an updater that ended without a result, or a ship deploying 3 hours (15 when it waits for the workers), failed. A ship that didn't go live goes back to its worker with the note and the log's tail, to fix and ship again; one that failed only because Devis stayed busy is marked `busy`, and its worker is told nothing needs fixing and to call `devis_ready_to_ship` again.
- **Telling you:** Today shows a banner while a ship deploys, for half an hour after one goes live, and for a week after one fails or rolls back, until dismissed. While a ship waits for the workers, the banner lists what it's waiting on and has **Ship now**, which writes `ship-N.now` so the deploy stops the work in flight and goes ahead (`POST /api/jarvis/devis/now`). While a ship deploys, the banner and Settings' status line also name the changes queued behind it. Settings lists the last 30 ships: what changed, the commit, the checks, the note and log, and which one is running.
- **Undo:** a live ship's Undo starts a domain whose worker reverts its commits on a new branch (keeping later changes when they overlap) and ships that like any other change, after your review. The ship then reads "undone by ship M".

### Installing

Devis installs from one `Devis-Setup-<version>.exe`, which `npm run installer` builds into `out\installer` (electron-builder's NSIS installer, set up under `build` in `package.json`).

- **The install:** per user and without admin, into `%LOCALAPPDATA%\Programs\Devis`, the folder `deploy-desktop.ps1` uses. It adds a "Devis" Start menu shortcut and no desktop one. It isn't signed yet, so SmartScreen asks the first time. Uninstalling keeps the data folder. Setup opens Devis when it finishes; a silent run (`/S`) doesn't.
- **What ships inside:** the Copilot runtime (`@github/copilot-sdk-win32-x64`), so Copilot works without the CLI, and MinGit in `resources\git`. Devis uses the machine's Git when it's 2.40 or newer and puts its own first on PATH otherwise. The Azure CLI isn't inside: Devis finds `az.cmd` on PATH, in `%LOCALAPPDATA%\Devis\azure-cli`, or where the Azure CLI's MSI puts it. Agency isn't inside either; both install from a button.
- **This machine:** a Settings card checks Copilot and its GitHub sign-in, the Azure CLI's sign-in to Azure DevOps, Git, Agency and VS Code (`/api/setup/checks`), when Settings opens and on Check again. Copilot and the Azure CLI get 25 seconds each. A gap never stops Devis: each row says what waits for it, and has the button that fixes it.
- **The buttons** (`/api/setup/actions/<action>`, `src/setup-actions.mts`): each runs as a job the page polls, one per action at a time (pressing twice joins the first). The latest job per action is kept, so a reload still shows how it went, and a job in flight keeps the service running.
  - **Install the Azure CLI:** downloads Microsoft's ZIP (`aka.ms/installazurecliwindowszipx64`, about 100 MB, with progress) and unpacks it with Windows' `tar` into `%LOCALAPPDATA%\Devis\azure-cli`, without admin. A broken earlier copy is replaced; the new one has to run `az version` to count.
  - **Sign in** (Azure, Copilot, GitHub): each checks first and skips the sign-in when you're already signed in. Azure and Copilot only sign in interactively, so a console window opens with `az login --allow-no-subscriptions` or `agency copilot login` (or `copilot login`); the job waits up to 15 minutes for the window to close, then checks the sign-in took, and says why when it didn't. GitHub opens no window: `gh auth login --web` runs hidden (tokens in the environment taken out, since gh won't sign in over them), Devis opens github.com/login/device in the browser, and the row shows the one-time code (also on the clipboard) and the link until gh finishes. The GitHub check reads gh's stored sign-in first (`gh auth token`), then asks GitHub who it is, so a CLI that's signed in but can't reach GitHub shows gh's own error rather than looking signed out. The GitHub CLI isn't installed for you yet: its row says how.
  - **Install Agency:** runs the Agency installer (`aka.ms/InstallTool.ps1`) hidden, up to 15 minutes, showing its last line. Copilot only moves to Agency when the service starts again, so the row then offers Restart Devis.
- **First run:** a new install (no `config.json` yet) opens a three-step window before the app: **Sign in & tools** (the same checks and buttons; Continue unlocks once the Azure CLI reaches Azure DevOps), **Azure DevOps** (the organizations your profile belongs to from `/api/setup/orgs`, plus any added by name, each narrowed to projects or left as the PRs that name you), and **Your Workspace** (the domain folder, starting with Windows, and the Teams catch-up). Open Devis saves the config, turns on the catch-ups, marks setup done and reloads, restarting first when Agency was just installed. Set up later goes straight to the app. Installs from before this never see it. The step you're on survives a reload.
- **`setup.json`:** next to `config.json` (saving the config rewrites that file whole). It holds whether setup is done and whether Devis starts at sign-in. The service writes it once at start, before the config is read: done when a config already exists. A missing or unreadable file reads as done, so it never traps anyone in setup.
- **Starting with Windows:** off unless you turn it on, in the first run or Settings › Setup. The desktop shell keeps Windows' sign-in entry in line with `setup.json`: `devis.exe --background`, which starts the service with no window and no questions, then exits. While it's on, the service doesn't exit on its own when the last window closes, so scheduled catch-ups run before you open Devis. Only packaged Windows builds add the entry, never a run from source or one with its own data folder (`ADO_PR_OPS_USER_DATA`).
- **The page asking the shell:** the page has no preload, so a folder chooser and the sign-in entry go through `window.open('/?shell-request=…')` on its own origin (`src/shell-request.mts`); the shell's window-open handler takes it, and a chosen folder comes back as a `devis:folder-picked` event. A browser tab has neither: the folder is typed, and Windows' entry waits for the desktop app.
- **Over a running Devis:** Setup and the uninstaller run `build\stop-devis.ps1` (from `build\installer.nsh`) before touching files, instead of electron-builder's check, which kills everything in the install folder. It stops Devis the way `deploy-desktop.ps1` does. With work in flight, Setup lists it: Yes stops it now (workers carry on from their next message), No waits up to an hour for it, Cancel leaves Devis running and quits. A silent run waits up to 10 minutes, then quits with exit code 2 and installs nothing. When the script can't run or can't stop Devis, electron-builder's check takes over. It reads `ADO_PR_OPS_USER_DATA`, so a test install with its own data folder never stops the real service.
- **Publishing:** electron-builder's own publishing is off (`"publish": null`), so a `GH_TOKEN` in the environment doesn't send it looking for a GitHub release. GitHub Actions publishes instead (see Releases).
- **From source:** `deploy-desktop.ps1` copies the whole package to a staging folder beside the install before it stops anything. It uses Setup's shutdown helper to check again for a reopened app or a bundled runtime, then renames the folders instead of copying over live files. The helper waits until every process it stopped has exited, but Windows can still hold the old folder for a moment (ship 32 failed on that), so the rename tries again for up to a minute, running the shutdown helper again between tries, and logs who holds it. A staging failure or a lock that outlasts that leaves the old install intact, and the error names the processes with a program file open there (through Restart Manager). The updater uses the install step in the deploy log, not just the old service answering, to decide whether files might need restoring. `build-info.json` marks a source build as not a release, so it never installs a release over itself (see Updates).

### Releases

Devis' source and releases live in `RELEASES_REPO` (`kipackjeongMS/devis`, private; teammates are invited with personal GitHub accounts). Releases aren't signed yet; `latest.json`'s SHA-512 is what install and update check.

- **Checks:** `.github/workflows/checks.yml` runs on every pull request on `windows-latest`: `npm ci`, both builds, then `scripts/run-checks.mjs`, which runs every `scripts/*-harness.mjs` the way self-change does. A harness that also fails on the pull request's base (built in a detached worktree) doesn't block. `npm run checks` runs the same against local master.
- **Releasing:** `.github/workflows/release.yml`. A merge to master publishes a pre-release, `<package.json version>-preview.<run>` (the Preview channel). A `v*` tag publishes a full release (Stable); the tag has to match `package.json`, so bump it first. Either way it checks against the commit before, then builds with `DEVIS_RELEASE=1` (`build-info.json` gets `release: true` and no source folder), runs `npm run installer`, writes `latest.json` (`scripts/release-manifest.mjs`: version, channel, file, size, SHA-512, commit), and publishes `Devis-Setup-<version>.exe`, `latest.json` and `install.ps1` with notes from the merged pull requests.
- **The one-line install:** in PowerShell, with the GitHub CLI signed in to an invited account: `gh release download -R kipackjeongMS/devis -p install.ps1 -O - | Out-String | iex`. `scripts/install.ps1` picks the newest stable release (`DEVIS_CHANNEL=preview` for the newest of all, `DEVIS_VERSION` for one), downloads `latest.json` and Setup to a temporary folder, runs Setup only when its size and SHA-512 match, and waits for it (not for the Devis it opens). The same line upgrades or repairs. `DEVIS_SILENT=1` runs Setup with `/S`.

### Updates

Settings › Updates (`src/updates.mts`, `/api/jarvis/updates`). There's no second update system: a release is one more thing the self-change updater deploys.

- **Checking:** 2 minutes after the service starts, then every 4 hours, and on Check now. The service runs `gh release list` through the GitHub CLI's own sign-in, so Devis keeps no token. Stable takes full releases; Preview takes pre-releases too. The newest one newer than the running version (semver, so `1.1.0-preview.3` comes before `1.1.0`) is what's out. A missing or signed-out `gh`, or an account that can't see the repository, shows in the card with its fix (Sign in to GitHub runs the setup action).
- **Downloading:** `gh release download` puts `latest.json` and its Setup in `jarvis\updates\<version>`. Setup is kept only when its size and SHA-512 match; otherwise it's deleted and tried at the next check. A download in flight keeps the service up.
- **Installing:** **When workers are done** (the default) installs as soon as it's downloaded; **Ask me** waits for a click on the card or the Today banner (Restart now, or When workers are done). The service copies `scripts\devis-updater.ps1` from the running build (packaged for this) into the updates folder and starts it detached with `-Release <version> -Installer <Setup>`. The updater keeps the install in `Devis.prev`, waits for the work in flight (or stops Devis at once for Restart now), runs Setup with `/S`, which waits up to 10 more minutes and exits 2 when Devis is still busy, and runs it again until an hour is up. Then it starts the new Devis and waits two minutes for a service that reports the release's version (`/api/service/status` now has `version`). When none does, it puts `Devis.prev` back ("rolled back"); when Setup never replaced anything, the old build stays ("failed").
- **Settling:** `release-<version>.result.json`, read every 15 seconds. A new build that has run 5 minutes with no word is live; an updater that ended without a result, or an install 3 hours old, failed. A version that failed or rolled back doesn't install on its own again (Install still works); one that only found Devis busy is tried again at the next check.
- **Builds from source:** a build without `release: true` in `build-info.json` (a deploy from source, or a ship) never installs a release on its own, since a release would replace its changes. It downloads nothing ahead. The card and the banner say why: your ships are in it, or it was built from your source. **Bring it into your source** starts a Devis domain whose worker fetches the release tag, merges it into its branch (keeping both sides) and ships it like any change. **Install anyway** (a second click confirms) installs the release over it, which puts the machine back on releases.
- **Telling you:** a Today banner while one installs, when one is ready and waiting to be asked, when a release is out for a build from source, for half an hour after one goes live, and for a week after one fails or rolls back, until dismissed. The card keeps the last 20 installs with their notes and logs.

### Housekeeping
The app runs all day, so everything it holds has a limit.

- **Requests:** the local API reads bodies up to 10 MB and answers 413 past that. A refused body drains for 5 seconds at most, then its socket is dropped. Headers must arrive within 30 seconds and a request within 10 minutes. Stopping the service closes idle sockets at once and the rest after 2 seconds.
- **ADO responses:** read up to 64 MB. A file diff costs memory for the changed lines, not the file's size; past 2,000 changed lines it shows the old side removed and the new side added instead of a line-by-line match.
- **Stored history:** every 6 hours, and at start, the app deletes notifications older than 90 days, finished review jobs older than 30 days, Workspace events older than 120 days, chat images not sent or pasted for 30 days, and Teams asks closed over 14 days ago, with the read position of any chat not read in that long, meetings (with their recaps) and chat and email summaries older than 14 days, and chat and email messages' rows three days after they're summarized. Reviews, domains, status lines and artifacts are kept.
- **Inbox watches:** a watch goes once its PR has been quiet for 30 days of polling, counted back from the org's last complete poll, so a closed app or a failing org never loses one. A new comment on the PR or thread keeps it. A PR that no longer exists (ADO answers 404) is dropped at once instead of failing the org's poll.
- **Workers:** a worker idle for 20 minutes lets go of its Copilot session; the next message resumes it. A failed recap is forgotten after 24 hours. PR checks are only kept for domains in Domains.
- **The Lead:** its chat is read once per change and shows the latest 200 messages.
- **Reviewer sessions:** remembered for 10 minutes, at most 500. A chat's state is dropped when its turn ends.
- **The page:** a request gives up after 5 minutes (10 seconds for the ping). Queueing a batch of reviews allows 30 minutes and a rephrase 40, since both wait on Copilot. Pollers never overlap themselves. Drafts, timelines and domain-sheet state are dropped once their domain leaves the Workspace, a to-do's draft once the to-do is gone, and fired reminders are forgotten after 6 hours.
- Terminals you open with `agency copilot --resume` are yours; the app doesn't close them.

### Accessibility

- Focus rings are a 2px `focus` (pale cyan) outline at a 1px offset, inset on full-width rows and tabs. They are never removed.
- Every icon-only control has an `aria-label`.
- The section tabs are buttons in a labelled `nav`, and the active one carries `aria-current`. The reviewers are a labelled `list`.
- In forced-colors mode, blur, the field and pane shadows are removed; selection bars and tab underlines use `Highlight`; the selected block gets a `Highlight` outline; and the severity, unread and status dots keep their colors.
- Under reduced transparency, every glass tier turns opaque and blur is off (see the Fallback Rule).

## Do's and Don'ts

### Do:

- Do use the tokens; add a token before adding a raw value.
- Do keep glass to panes, heads, floats, dialogs and pipeline blocks, and keep everything inside a pane as tints.
- Do keep one emissive cyan per view, and let severity and diff colors carry meaning.
- Do set IDs, branches, build numbers and other readouts in Cascadia Mono.
- Do check new components in `web/design-system.html`, at 1440px and below 1100px, in both themes (the Theme select in its sidebar), and with reduced transparency on.

### Don't:

- Don't make rows, cards, badges or fields their own glass; nested blur muddies the content and costs frames.
- Don't put a backdrop blur on anything the size of the window (a dialog's scrim, a sheet). It redraws everything under it whenever anything changes; on a machine without a GPU that's the difference between the display's full rate and a stutter.
- Don't let anything other than cyan glow, and don't glow decoratively: glow means selection, focus, running or the primary command.
- Don't drop a float, head or dialog below 84% opacity; code and diagrams must never ghost through.
- Don't hard-code a color that only works on one theme; add a token with a dark and a light value.
- Don't use colored side stripes on blocks, rows or cards.
- Don't use emoji as icons; use `icon()` from `web/src/icons.ts`.
- Don't put a `<button>` on the page without a base class.
- Don't show raw HTML or Markdown in previews.
