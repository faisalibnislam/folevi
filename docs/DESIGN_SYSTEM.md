# Design system: “Warm Folio”

Folevi feels like good stationery on a warm desk: cream paper, cocoa ink, a touch of ember. Surfaces are
soft and slightly tactile (a subtle skeuomorphism): controls have a top highlight and a soft cast shadow,
panels have an inner white rim, and the page lifts off the canvas like a sheet of paper. Nothing is
glossy, nothing bounces, and every effect stays quiet enough that writing remains the focus.

**The web app is the only implementation.** Folevi for Mac shows the web app's interface in the system's
web view (`docs/DESKTOP.md`), so it has the same fonts, colors, radii, shadows and layout by construction. In it the
page carries `data-desktop="mac"` and keeps room for the window buttons (`.ui-traffic-space`).

## Source of truth

`packages/design-tokens/src/tokens.json` → `pnpm tokens` generates
`generated/tokens.css` (CSS custom properties; light/dark via `prefers-color-scheme` and `data-theme`),
and `generated/tokens.ts`. CI fails when generated files are stale and runs the
contrast check (every semantic text pair ≥ 4.5:1 in both themes, focus ≥ 3:1).

## Type

| Role | Family | Loaded by |
| --- | --- | --- |
| Body text and UI (and the default “System” note font) | **Instrument Sans** 400–700 | `next/font/google` (self-hosted) |
| Titles and larger UI text (`.ui-display`: view/section/dialog titles, note titles, card titles, folder names, the wordmark) | **Spectral** 400/500/600/700, italic | `next/font/google` (self-hosted) |
| Document font “Serif” | **Spectral** (same family) | `next/font/google` |
| Document font “Mono”, code | **JetBrains Mono** 400/600 | `next/font/google` |

### Type scale

One scale of named roles, Apple's text styles, for every piece of UI text. Each role has two sizes: the
compact desktop size (the web app and Folevi for Mac) and Apple's default Dynamic Type size (the iPhone and
iPad apps, and Android's: `<html data-iphone>` or `data-native`). The tokens live in
`packages/design-tokens/src/tokens.json` (`font.role`), become `--type-<role>` / `--type-<role>-leading`
(switched under the app markers in `generated/tokens.css`) and the Tailwind classes below, so one class is
right on every platform: `text-body` is 14 px on the desktop and 17 pt on the iPhone.

| Role | Class | Desktop (px, size/leading) | iPhone and iPad (pt) | Used for |
| --- | --- | --- | --- | --- |
| Large Title | `text-large-title` | 32/38 | 34/41 | a screen's large title, empty pages ("This page isn't here") |
| Title 1 | `text-title-1` | 24/30 | 28/34 | view titles, plan names, big numbers |
| Title 2 | `text-title-2` | 20/26 | 22/28 | Home's sections, dialog titles on the Mac, help sections |
| Title 3 | `text-title-3` | 17/22 | 20/25 | panel and card titles, empty states' titles |
| Headline | `text-headline` (semibold) | 15/20 | 17/22 | group labels inside a section, emphasised rows, figures |
| Body | `text-body` | 14/20 | 17/22 | row titles, menu items, inputs, the AI composer, messages |
| Callout | `text-callout` | 13/18 | 16/21 | buttons, segmented controls, chips, selects |
| Subheadline | `text-subheadline` | 13/18 | 15/20 | row descriptions, secondary text, list text in panels |
| Footnote | `text-footnote` | 12/16 | 13/18 | helper text under controls, disclaimers, timestamps, meta |
| Caption 1 | `text-caption-1` | 12/16 | 12/16 | compact meta on the phone (a chip's count) |
| Caption 2 | `text-caption-2` | 11/14 | 11/13 | badges, keyboard hints, the desktop's small-caps headers |

- **Section headers**: `.ui-caps`, one style everywhere: small caps (Caption 2, semibold, +0.06em,
  `ink-faint`) on the desktop; in the apps the inset grouped list's header, Footnote 13 semibold uppercase
  (+0.04em, `ink-muted`). `.ui-caption-caps` is the same header for code that is only ever on the phone.
- **Group labels** inside a section are Headline, never smaller than the rows they head.
- **Helper text** is Footnote in `ink-muted` (13 pt on the phone at least); `ink-faint` is for
  placeholders and disabled text only.
- Text fields on a touch screen are at least `--type-input-min` (16 px), or iOS zooms the page.
- Weights: Regular for text, Medium (500/550) for controls, Semibold (600) for headlines and titles.
  Display titles (`.ui-display`) set in Spectral take the same roles.
- **Out of the scale**: the note's own typography (the editor's body 16 px and headings, note titles 38 to
  40 px, code blocks, sticky notes, mind maps, chart titles, slides), images drawn without CSS (Open Graph),
  pictures of the app (the onboarding's and the marketing site's miniatures) and the marketing site's display
  type (whole px, 11 and up). `font.document` keeps the note's body (16) and title (38) sizes.

Tracking: headings `tight` (−0.022em), titles/large UI `snug` (−0.012em), body `normal` (−0.006em), small
caps `caps` (+0.06em). Headings use the `heading` (cocoa) colour, weight 600.

**Checks.** `apps/web/test/type-scale.test.ts` fails on any font size outside the roles (arbitrary Tailwind
sizes, Tailwind's own `text-sm`/`text-xs`…, raw px in CSS `font-size`/`font`, inline `fontSize` numbers),
with a short allow-list for the exceptions above, and checks both scales against Apple's sizes.

## Spacing

A 4 pt grid. The tokens (`space`) use Tailwind's step names, so `p-3`, `--space-3` and 12 px are the same
thing: 0, 2, 4, 6, 8, 10, 12, 14, 16, 20, 24, 28, 32, 36, 40, 44, 48, 56, 64, 80, 96. 2, 6, 10 and 14 are
for the insides of small controls; everything from 16 up is a multiple of 4. 1 to 3 px is only for optical
nudges (a hairline, an icon on a text line).

| Role (`spaceRoles`) | Desktop | iPhone / iPad |
| --- | --- | --- |
| Screen side margins | 32 | 16 (20 on the larger phones, Apple's readable margins) |
| Between sections | 32 | 28 |
| Section header to its content | 12 | 8 |
| Between groups in a section | 16 | 20 |
| Row padding (x / y) | 10 / 8 | 16 / 12 (rows 44 pt, 52 with an icon) |
| Between rows | 4 | 0 (separators) |
| List inset | 8 | 16 |
| Icon to label | 8 | 12 |
| Button padding (x) | 12 | 16 |
| Between controls | 8 | 8 |
| Sheet and panel content inset | 20 | 16 |
| A bar to the content under it | 8 | 12 (a themed note's cover sits 12 pt under the bar) |
| Toolbar items | 4 | 8 |

**Checks.** `apps/web/test/spacing-scale.test.ts` fails on padding, margins, gaps and offsets off the grid
(arbitrary Tailwind values such as `p-[7px]`, steps such as `p-4.5`, odd px in CSS), with a short list of
measured exceptions (a 44 pt hit target around a smaller control, Apple's 52 pt rows, AppKit's menu insets).

## Native type scale

For the native apps (`apps/native-kit`, `FoleviDesign`): each role is the Dynamic Type text style of the same
name, so it scales with the person's text size setting. Use the system font for UI text (Instrument Sans
only where the web shows it as a brand face) and keep the weights above.

| Role | SwiftUI `Font.TextStyle` | UIKit `UIFont.TextStyle` | Default size (pt) | Weight |
| --- | --- | --- | --- | --- |
| Large Title | `.largeTitle` | `.largeTitle` | 34 | Semibold for screen titles |
| Title 1 | `.title` | `.title1` | 28 | Semibold |
| Title 2 | `.title2` | `.title2` | 22 | Semibold |
| Title 3 | `.title3` | `.title3` | 20 | Semibold |
| Headline | `.headline` | `.headline` | 17 | Semibold |
| Body | `.body` | `.body` | 17 | Regular |
| Callout | `.callout` | `.callout` | 16 | Regular / Medium for buttons |
| Subheadline | `.subheadline` | `.subheadline` | 15 | Regular |
| Footnote | `.footnote` | `.footnote` | 13 | Regular; section headers Semibold uppercase |
| Caption 1 | `.caption` | `.caption1` | 12 | Regular |
| Caption 2 | `.caption2` | `.caption2` | 11 | Regular / Semibold for badges |

Section headers: Footnote, semibold, uppercase, +0.04em, secondary label colour. Group labels: Headline.
Helper text: Footnote, secondary label colour. On macOS (a native Mac window), the desktop column applies.

Where `FoleviDesign` (`Fonts/Typography.swift`, branch native-app) differs today: `body` is 16 (17 here),
`title` 25 (Title 1 is 28), `title2` 20 (22), `title3` 17 (20), `callout` 14 (16), there is no Subheadline
(15) for row descriptions, and `caps` is 11 (an iOS section header is Footnote 13). It reads the legacy
`font.size` tokens, which stay in tokens.json until it moves to `font.role.ios`.

## Native spacing scale

The same 4 pt grid (`space`, `spaceRoles` in tokens.json): screen margins 16 pt (20 on the larger phones),
sections 28 apart, 8 from a section's header to its rows, rows 44 pt tall (52 with an icon) with 16 pt side
insets and 12 between an icon and its label, buttons 16 pt side padding and 44 pt tall, sheets 16 pt content
insets, 12 pt between a bar and the content under it.

## Color

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| canvas | `#FAF6F3` | `#15110F` | app background (with ambient glow) |
| sidebar | `#F5EEEA` | `#1B1513` | sidebar, inspector panel tint |
| surface | `#FFFFFF` | `#211A18` | the page sheet, cards, panels |
| surfaceRaised | `#FFFFFF` | `#2A221F` | menus, popovers, active pills |
| surfaceSunken | `#F3ECE8` | `#120E0D` | segmented tracks, inputs, wells |
| ink / heading | `#1D1814` / `#4A2F2C` | `#F6F0EC` / `#F7DDD1` | text / headings |
| inkMuted / inkFaint | `#6B5A56` / `#7A6863` | `#BCA8A2` / `#A89590` | secondary / tertiary text |
| line / lineStrong | `#EDE3DF` / `#D8C8C3` | `#352B28` / `#4D403C` | hairlines |
| accent / accentStrong | `#78534E` / `#4A2F2C` | `#F2C3B0` / `#FAD9CB` | primary buttons, links, selection chrome |
| accentSoft / accentSoftInk | `#F6E9E5` / `#5E3A35` | `#3A2723` / `#F6D5C8` | active nav, chips, hovers |
| ember / emberInk / emberSoft | `#F46036` / `#B0401B` / `#FDE9DF` | `#FF7A4D` / `#FF9C78` / `#3B221B` | highlights, badges, drop indicator, “today” |
| glowPeach / glowRose | `#FFD0AE` / `#EAD3E3` | `#5A3222` / `#3E2638` | ambient canvas glow only |
| moss · marigold · plum · coral | green · orange · mauve · coral | lifted for dark | page accents, tags, covers |

### Neutral app chrome (web product)

Inside the product the chrome is neutral so the notes carry the colour: their covers, artwork and
accent colours. `AccountGate` sets `data-chrome="neutral"` on `<html>`, and `globals.css` overrides the
surface tokens for that scope only (the marketing site keeps the warm palette above):

| Token | Light | Dark |
| --- | --- | --- |
| canvas / sidebar | `#FFFFFF` / `#FFFFFF` (pure white; the sidebar is separated by a hairline) | `#101011` / `#18181A` |
| surface / raised / sunken | `#FFFFFF` / `#FFFFFF` / `#F1F1F3` | `#1C1C1E` / `#29292C` / `#0B0B0C` |
| ink / heading | `#18181B` / `#0B0B0C` | `#F2F2F3` / `#FAFAFA` |
| muted / faint | `#56565E` / `#67676F` | `#A6A6AE` / `#93939B` |
| accent (primary buttons) / accentSoft (hovers, active rows) | `#1F1F22` / `#EFEFF1` | `#F2F2F3` / `#2A2A2D` |

The ambient canvas glows are off in the neutral chrome. Ember stays for small signals (active markers,
"today", drop indicators).

## Note themes

A note's theme (`cover.kind` "art") is an image plus everything a note takes from it. The 57 built-in themes
(`art-01` to `art-57`) are images in `packages/design-tokens/covers/source`, made into WebP versions (3200 px,
1600 px, and a 640 px thumbnail) and a palette by `packages/design-tokens/scripts/covers.mjs`, served from
`/covers`. Admins add their own and change any theme in the admin console's Theme manager ([ADMIN.md](./ADMIN.md));
those live in the `noteThemes` table. `convex/lib/themes.ts` holds the shared rules.

- **Image**: the cover and the page background behind the note (blurred if the note asks).
- **Colours** (`packages/design-tokens/src/palette.ts`): page, text and accent for light and dark mode, five
  named text colours and four highlights. Used while the note's colours are on Auto.
- **What a note starts with**: picking a theme sets the document colour (Auto unless the theme names one),
  text colour, separator and font type, like a real theme. People can change them afterwards.
- **Typefaces**: people pick a font type (Modern, Serif, Mono, Soft); the theme decides which family draws
  it, from a pool of Google fonts self-hosted by next/font (`apps/web/src/app/fonts.ts`), each with regular,
  bold and italic. Modern: Inter, DM Sans, Plus Jakarta Sans, Figtree, IBM Plex Sans. Serif: Spectral,
  Newsreader, Fraunces, Lora, Source Serif 4. Mono: JetBrains Mono, IBM Plex Mono, Source Code Pro, Roboto
  Mono, Space Mono. Soft: the system's rounded face, Nunito, Rubik, Andika, Mali. A note with its own image
  or no theme uses Inter, Spectral, JetBrains Mono and the system's rounded face. Each font type is set to
  its standard face's x-height (`font-size-adjust`), so every family reads at the same size.
- **Cover tone**: no grain. Under the title the image is toned in the theme's own colours so the title reads:
  a deep shade of the key colour multiplied in under a white title, the page colour screened in under a
  dark one.
- **Who can pick it**: Everyone, or a plan and up. A theme can be a draft (hidden), published, or retired
  (hidden, but notes that use it keep it). The server checks a theme is published and on the note's plan
  whenever a note switches to it.

Page accents: the “Accent” page accent renders **ember**; moss, marigold, plum and coral render their
own color. A cover's own color (`cover.value`) wins over the page accent.

## Controls

One scale for every control: fields, dropdowns, buttons, icon buttons and segmented switches (the owner,
2026-11-26: "use consistent rules/size/space for all UI elements"). The reference is All notes' toolbar (Filter
notes, Sort, the three-way view switch): every control that sits in a row is its height, on the web and in
Folevi for Mac, Windows and Linux; the touch apps scale it to 44 pt. The tokens live in
`packages/design-tokens/src/tokens.json` (`control`), become `--control-*` variables (touch values under
`data-iphone` / `data-native` and any coarse pointer) and `FoleviTokens.Control` for the native apps.

| Role | Desktop | Touch | Class / variable |
| --- | --- | --- | --- |
| Control height (a toolbar's fields, dropdowns, buttons, icon buttons, segmented tracks, a dialog's footer, a form's fields) | 36 | 44 | `h-control`, `size-control`, `--control-height` |
| Compact height (a segment inside its track, controls inside menus, popovers, cards and dense chrome) | 28 | 36 | `h-control-sm`, `size-control-sm`, `--control-compact` |
| Padding (x), text button and field | 12 | 16 | `px-3` |
| Padding (x), compact | 10 | 12 | `px-2.5` |
| Field text beside a leading icon | 36 | 44 | `pl-9` (icon at 12) |
| Between controls | 8 | 8 | `gap-2`, `--control-gap` |
| Segmented track inset | 4 | 4 | `.ui-seg` (10 = 6 + 4) |
| Icon in a control | 16 | 20 | `--control-icon` (set by CSS, whatever the icon's own size) |
| Icon in a compact control, a dropdown's chevron | 14 | 18 | `--control-compact-icon` |
| Icon stroke | 1.5 px | 1.75 px | `--control-icon-stroke` (non-scaling, so every size draws the same line) |
| Corner | 10 | 10 | `rounded-control` (a segment 6, `rounded-chip`) |
| Edge | 1 px `line` | 1 px `line` | `--control-ring`: drawn inside the box, so a control is exactly its height |
| Label weight (buttons, segments) | 550 | 550 | `--control-label-weight` |
| Value weight (field text, a dropdown's choice) | 400 | 400 | `--control-value-weight` |

- **Which control.** A toolbar has one filled button, its main action (New folder, New template, Add task,
  Upload); everything else is a field (Filter), a quiet dropdown (Sort), a segmented switch (the view) or a
  secondary button. Toolbars carry `data-toolbar` (ListPageHeader's title row too).
- **One edge.** Fields, secondary buttons, segmented tracks and cards (`.ui-card`) share one edge: `--control-line`
  (`--color-line`; `line-strong` with Increase Contrast), 1 px, inside the box. Primary, quiet and danger buttons
  have none. Focus replaces the edge with the focus ring.
- **Components.** `Button` sizes `md` (default, `h-control`), `compact`, `icon` and `icon-compact`;
  `ListPageHeader`'s `ROW_CONTROL`, `ROW_SEG`, `ROW_ICON_BUTTON`, `RowSort` and `FilterField`; `.ui-seg` sizes
  its track and segments from the scale. A text area (or a composer that grows) marks itself `ui-grow` and keeps
  its own height and padding.
- **Mac, Windows and Linux** draw the same sizes (the Mac look's 28 pt buttons are gone). No control sits under
  the Mac's window buttons (`.ui-traffic-space`) or Windows' caption buttons (`--win-caption-inset`, 40 px tall).
- **Checks.** ESLint `folevi/control-scale` (`apps/web/eslint-rules/control-scale.js`) fails on a control's height
  or padding off the scale (`h-8`, `h-[34px]`, `py-2`, `px-3.5`, `w-8 h-8`) in any class string with `ui-btn`,
  `ui-input`, `ui-seg` or `ui-control`, and in a `<Button>`'s className. `apps/web/e2e/control-scale.spec.ts`
  measures every toolbar's controls in Chromium and WebKit, in the web, Mac and Windows looks, light and dark, a
  dialog's footer, the touch layout's 44 pt and the window-button corners, and fails on any height, corner, edge,
  weight or icon off the scale.

## Shape and depth

### Corners

One scale, 18 at most, nothing fully round (avatars, dots, swatches and switches included), except the iPhone app's floating glass (the last three rows). The tokens live in
`packages/design-tokens/src/tokens.json` (`radius`), become `--radius-*` variables and the Tailwind classes below,
and `tokens.radius` for images drawn without CSS (Open Graph cards).

| Token | px | Class | Used for |
| --- | --- | --- | --- |
| container | 18 | `rounded-container` | Large containers: the window, view column, cards, modals, dialogs, sheets |
| panel | 14 | `rounded-panel` | Panels, dropdowns, context menus, popovers, the floating bar and dock |
| folder | 9 | `rounded-folder` | Folders only: folder cards and the folder icon (35% less round than a panel, owner 2026-11-25) |
| control | 10 | `rounded-control` | Buttons, inputs, selects, segmented controls, tabs, smaller cards |
| small | 8 | `rounded-small` | Compact controls and menu items |
| chip | 6 | `rounded-chip` | Badges, tags, chips, segmented items, list rows, avatars |
| tiny | 4 | `rounded-tiny` | Tiny elements: kbd hints, checkboxes, swatch dots, inline marks |
| none | 0 | `rounded-none` | Square edges |
| float | 40 | `rounded-float` | iPhone app only: a sheet floating inset from the screen's edges (concentric with its corners) |
| sheet | 28 | `rounded-sheet` | iPhone app only: bottom sheets, cards on glass, Foli AI's composer |
| capsule | full | `rounded-capsule` | iPhone app only: floating glass buttons, pills and the tab bar |

**Nesting.** A rounded element inside another follows inner = outer - inset, so the curves run parallel.
When that result isn't on the scale, the inset changes, not the token. Recipes in use:
18 = 14 + 4 (window and tab strip), 14 = 10 + 4 (bars, dock, composer), 14 = 8 + 6 (menus: 6px padding,
8px items), 10 = 6 + 4 (segmented controls: 4px padding, 6px items). An element inset by the outer
radius or more sits clear of the curve and takes its own role's token.

**Checks.** `apps/web/test/radius.test.ts` fails on any corner set outside the scale (arbitrary Tailwind
values, Tailwind's own sizes, raw CSS values, inline numbers). Nesting is checked in the browser on the
app's views and every website page at desktop and phone widths.

Shadows (`--shadow-*` / `FoleviShadow.*` / `NativeShadow.*`): one hierarchy, written as an edge plus a level
(`docs/SHADOWS.md`; `apps/web/test/shadow-scale.test.ts` fails on anything else).

- Edges, no elevation: `hairline` (a 1px ring), `edge` (a solid surface's top sheen and ring), `control` and
  `primary` (button skins).
- Levels, drops only, each deeper than the last: `raised` (a control off its track: chosen segment, active tab,
  knob), `resting` (cards, the page, glass panels), `lifted` (a card under the pointer or dragged), `floating`
  (menus, popovers, tooltips, toasts, toolbars, the Ask Foli AI button) and `overlay` (dialogs, sheets, the command
  palette). Flat is an edge with no drop.

Buttons are deliberately light on skeuomorphism: `primary` and `control` shadows are faint (a soft
1–3px cast and a barely visible top highlight). Primary button fill: `accent` with at most a 4% lighter
top; text `accentInk`, 13–14px semibold; pressed = 4% darker. Secondary: `surfaceRaised` with a hint of
`surfaceSunken` at the bottom; pressed = `surfaceSunken`.

## Canvas

The canvas is `canvas` plus two very large, very soft radial glows (peach at the top right and rose at
the bottom left, ~35% opacity in light, ~50% in dark), fixed behind content. No textures, no lines.

## Layout (app)

```
┌ left sidebar ─────────────┬ tab strip: ▯ │ ⌂ Home ┊ 📄 Note A × ┊ 📄 Note B ┊ … +  ──────────────────┐
│ ▣ Folevi            🔔    │ toolbar (52px): title / breadcrumb                   (☁ 💬 ⤴ …)       │
│ list views: app folders   ├──────────────────────────────────────────────────────────────────────┤
│ pages: the page's tools   │        ╭──────────── page sheet ────────────╮                        │
│  Title · In Folder        │        │ cover · Title · blocks…            │                        │
│  [☰ ✓ 📎 🔍]              │        ╰────────────────────────────────────╯                        │
│ ◉ Personal / You    ⇕     │              [ + Insert  T Format  🖌 Style  ⓘ Info ]                  │
└───────────────────────────┴──────────────────────────────────────────────────────────────────────┘
```

- **Corners**: the scale under Shape and depth (18 / 14 / 10 / 8 / 6 / 4), nested by inner = outer - inset.
- **Sidebar top**: the Folevi logo (the white F on a black disc + wordmark), which goes to the Home tab, and
  notifications. **Sidebar bottom**: one button with the workspace's mark and name over your name; its
  menu (opens upward) holds everything, grouped with dividers: workspaces (✓ current) + New team
  workspace · Invite people (modal) · Members · Workspace settings · Account settings · Security &
  sessions · Help (· Admin console) · Sign out. Team workspaces show a square logo (6px); the personal
  workspace (always named **Personal**) shows your profile picture (round). No workspace name in page
  breadcrumbs (Home is one click away).
- **Sidebar menu** (panel icon, `SidebarMenu`): Hide / Show sidebar (⌘\), Focus mode, and (on notes only)
  Show folders / Show document. It sits in the sidebar (next to notifications; top-right of a note's
  sidebar) and moves to the start of the tab strip only while the sidebar is hidden.
- **Tab strip** (48px, every view except phones): the tabs: a Home tab (house;
  shows the last list view's name while current) and one tab per open note (doc icon + title, close ×
  on hover or when current, middle-click closes). Folders open like Finder: a folder (or the Folders page)
  shows in a folder tab that navigates instead of adding a tab (the one on screen, else the one used last;
  a folder open in another tab switches there); ⌘-click, middle-click and "Open in new tab" add one behind.
  Back and Forward are each tab's own (lib/app/tabs.tsx, the Mac's TabsModel). Every tab is an outlined 6px rounded rectangle,
  128–210px wide, shrinking evenly; closed tabs sit back (light grey fill, hairline, muted text) and the
  open tab comes forward (white, firm dark outline, soft shadow, semibold). A focus ring shows only for
  keyboard focus. **+** follows the last tab. When they overflow, the strip scrolls with soft edge fades and keeps the current tab in
  view. Tabs are remembered per account on the device (at most 12);
  closing the current tab goes to its right-hand neighbour, else Home.
- **Left sidebar, list views**: the app navigation: Home, Starred (with starred pages nested),
  Drafts, Tasks, Shared with Me, Templates; Folders; Tags; Archive, Trash. Starred, Folders and Tags show
  at most 5 items (plus the one you're in) and then "+N more" / "View all". The **Folders** and **Tags**
  section titles are links to **All folders** (`/folders`: search, sort by name / last updated / most
  pages / newest, grid or list, page counts, New folder) and **All tags** (`/tags`: search, sort by name /
  most used / newest). Calendar is reached from
  Tasks (and ⌘K).
- **Left sidebar, pages** (default; "Show folders" switches back to the navigation): the page's icon
  and title with a breadcrumb ("In Workspace › Folder › Parent page"), then four icon tabs:
  **Table of contents** (title + headings + nested pages, current section marked), **Tasks** (the
  page's to-dos with checkboxes and a done count), **Attachments & links** (images/files; bookmarks,
  web links and page links), **Find** (matches highlighted in the page with the CSS Custom Highlight
  API, ↑/↓ or Enter/Shift+Enter to step, result snippets).
- **Toolbar**: 52px. Back/forward pill pair and **+** (new page); on pages the breadcrumb shows here
  only when the left sidebar is hidden. Right side on pages: presence, then **one icon group**: save
  state (cloud with a status dot; the popover explains it), comments, share, more (…). Other views keep
  the labelled sync pill.
- **Floating note**: the note sits in a rounded panel (radius 22, hairline + soft shadow) between the
  sidebars, filled with the page's **artwork**, the same artwork that is the note's cover (a quiet
  sunken grey when the page has none). The sheet floats centred in it; sidebars and the inspector sit flat on the chrome behind.
- **Page sheet**: radius 22, `sheet` shadow, readable width 640/760 (Wide page: 960) + 128px padding;
  cover inside the sheet's top; icon overlapping the cover edge on a raised rounded square.
- **Page tools dock** (no right sidebar; the note keeps the full width): a floating pill docked at the
  bottom centre of the note, **Insert · Format · Style · Info** (icon + label; icons only on phones; the
  active tool is a black pill). Each opens its panel as a floating card above the dock (from 1400px wide
  it sits in the bottom-right margin so it never covers the text column). Pressing the tool again, ×
  or Escape closes it and returns focus; ⌘⌥I toggles the last tool. Comments open in the same card.
  The note gains bottom padding so its end scrolls clear of the dock and the open card.
  - **Format** (like Craft): *Text*: Title · Subtitle · Heading (headings 1–3), Strong · Body · Caption
    (paragraph text styles); *Groups*: Page · Card (a card group draws consecutive blocks as one raised
    card); a marks row (bold, italic, strike, code), a list row (to-do, toggle, bullets, numbers),
    indent/outdent and alignment (left, center, right, justify); *Decorations*: Focus (a bar in the
    block colour with a soft tint) · Block (a filled rounded background); *Color*: Auto + 11 block
    colours; *Font*: System · Serif · Mono · Rounded for the block. Quote, callout, code, underline,
    highlight, links and inline text colour sit under "More". All of these are optional block props
    (`textStyle`, `group`, `decoration`, `color`, `align`, `font`) in the block spec.
  - **Style** (like Craft): a live preview with **All styles** (12 presets; each sets an artwork plus
    document colour, text colour, font and separator) and **Tailored style** (built from the artwork);
    *Artwork*: one choice used for both the cover and the page background (none, an accent gradient,
    an accent colour, or any of the 20 artworks); *Color*: Document color (auto, white, paper, ivory,
    mist, sage, blush, night), Text color (auto, ink, slate, navy, forest, plum, brown, white), Accent;
    *Separator style*: line · dots · doodle; *Font*: System · Serif · Mono · Rounded; *Advanced*:
    Wide page. An explicit document colour is an explicit appearance: light sheets keep dark text and the
    night sheet keeps light text in either app theme. (`style.backdrop` still exists in the schema for
    older pages; choosing an artwork clears it.)
  - **Info** has two views: *Page info* (properties, stats, location, tags, activity) and *Actions*.
    **Comments** open from the toolbar as their own panel with a back link to the previous tab.
- **Narrow windows**: under 1000px wide the sidebar starts folded away (⌘\ or the sidebar button opens it; the
  saved choice is for wider windows). Under 768px it's a drawer, and the phone bar names the view and has New note.
  Settings puts its sections in a row above the page when the view is under 768px wide (a container query), and
  Foli AI's conversation list is a drawer under 1100px.
- **Tasks** keeps a readable centred column (768px at most), unlike the edge-to-edge card views: a list of
  one-line rows is easier to scan narrow. Its hint ("Every task lives in a note…") is a footnote under the list.
- **Empty lists** show only their empty state: no count, Sort or layout switch over it.
- **Sidebar Folders / Document**: chosen from the sidebar menu on notes (no switch at the sidebar bottom).
- **No big page titles** on list views (Home, All notes, Drafts, folders, tags, Starred, Templates,
  Shared with Me, Folders, Tags, Tasks, Calendar): the small title in the 52px toolbar names the view, and the key fact sits
  right after it in muted 12.5px text (e.g. "48 notes", "12 templates", "52 folders", "3 pages · across all
  workspaces", "Today · 4 open", "September 2026"; a "+" when more are still loading), announced as a status. Sort and layout controls sit
  right-aligned at the top of the content. **Except a folder's page and the Folders page** (the owner, 6 November
  2026, "A. One compact row"): each has ONE title row and no toolbar under it (`ListPageHeader`, native
  `WebListPageHeader`). Left to right: a folder's glyph (the sidebar's `FolderGlyph`, 22 px), a nested folder's way
  up as quiet links in muted text ("Work ›", each step opens that folder; no "Folders ›" step), the name in the
  display serif (Title 1 on the desktop and Mac, Title 2 in the iOS scale), the count in muted body text ("5 notes",
  "7 folders", "1 of 14 folders" while searching), flexible space, then the controls: the Folders page's search
  (its width follows the window's, up to 300 px), Sort as one compact control (the sort icon, the current choice and
  a chevron, `RowSort` / `WebRowSort`; "Sort" is its name and tooltip, no label), the view switch, and the page's
  actions: a folder's Share and "…" as icon-only buttons (tooltips "Share" and "More"), the Folders page's New folder
  as its one primary button (the top bar's New folder isn't shown there). Every control is one height (32 px; 44 on
  touch in the web, 36 pt on the iPad) and sits level with the name. A folder's page has no New note of its own: the
  top bar's makes the note in the open folder; no "Drag to arrange" hint either. On a narrow window the controls wrap
  onto a line of their own under the name, which truncates before anything overlaps. A folder's subfolders sit under
  a small "Folders" section heading. The title row and the cards share the same left and right edges. Phone layouts
  keep their own chrome.
- **Home** is a dashboard: *Recent notes* and *Starred* are single sideways-scrolling rows on the page
  itself (no tray), with white fades at an edge while there is more to scroll that way of the latest
  10 notes (snap scrolling, hidden scrollbar, round arrow buttons at either end that appear only when
  there's more that way), and *Recent folders* is two whole rows. Each has "See all" (All notes `/notes`,
  Starred, All folders).
- **Notes have no emoji icon** in the web UI: the page header starts with the title, and wherever a
  page needs a marker (tabs, starred list, search, links to pages, lists) it's a plain document glyph.
  (The `icon` field still exists in the data; it just isn't shown or edited.)
- **Dropdowns are Folevi's own** (`Select`, never the OS menu): a pill button with a chevron that opens a
  rounded listbox (check on the chosen option). It follows the select-only combobox pattern (↑/↓,
  Home/End, type-ahead, Enter/Space, Escape) and opens in the top layer, so it works in dialogs.
- **Tabs are notes**: a tab belongs to a top-level page and keeps its name; nested pages open inside it
  and never get a tab of their own (opening one from anywhere switches to its note's tab).
- **Save state is a small icon everywhere** (cloud + status dot, details in its popover).
- **Folders have colours, not emoji**: a simple filled, upright folder icon (`FolderGlyph`, the same
  silhouette as the big folder cards: a lighter back cover and the front with its stepped tab) in one of
  the note themes' light page colours (one per distinct colour, named after its theme; `covers/folder-colors.json`, written by `scripts/covers.mjs`) with a subtle dark outline (`FOLDER_COLORS`; new folders get a random one). The colour picker is a 5-wide grid of rounded
  squares. One folder menu (`FolderMenu`, "…" on hover in the sidebar, on folder cards and list rows):
  New note in folder, New subfolder…, Rename…, Change color…, Move to top level (nested), Copy link,
  Invite people… (owners/admins; collaboration is per workspace), Delete folder…. No "Move into…".
- **Sidebars have no divider line**; the sidebar tint alone separates them from the page.
- **New notes go to Drafts** wherever they're created; the sidebar shows the Drafts count like Tasks.
- **App chrome is black and white**: primary buttons, active markers, counts, focus rings and
  selection are neutral; orange (ember) stays only as a note accent a page can choose.
- **Glass** (the app's chrome): translucent, frosted panels over an ambient canvas. Tokens `--glass-*` in
  `globals.css` (light and dark). The canvas is a soft neutral light; on a note, Shell's ambient layer shows
  the note's own style image (its thumbnail, blurred 56px, saturated, under a veil) so the note's colour glows
  through the chrome while the chrome itself stays neutral. The sidebar is a floating `ui-glass` panel
  (radius 14, 8px from the window edges, above the content in stacking order so its menus can spill over);
  list views sit on a nearly opaque `ui-content` panel; a note's page panel sits straight on the canvas. The
  tab bar is `ui-glass`; the dock, inspector, menus, dropdowns, dialogs and command palette are `ui-pop`
  (stronger tint for legibility). Buttons are flatter (solid primary, glass secondary), hovers use
  `--glass-hover`, the selected sidebar item a lighter glass pill. `prefers-reduced-transparency` swaps all
  glass for solid surfaces and hides the ambient layer. Write `-webkit-backdrop-filter` before
  `backdrop-filter` in hand-written CSS: the build keeps only the prefixed one otherwise.
- **Note cards** (Home, All notes, folders, Drafts…): a portrait **notebook** (20:27): nearly square corners
  at the spine and rounded ones on the open edge, a grey page block peeking out past the right edge and the
  bottom, and a soft shadow falling down and slightly left. A plain spine down the left (6% of the width)
  carries the note's style (artwork, uploaded image, or a light grey for Plain). The cover uses the note's
  own sheet and text colours: serif title (up to 2 lines), created age in sentence case ("10 hours ago", "Sep 10" from a week out; `ageText` in `lib/format.ts`, the one relative-time wording), the opening text from
  `documents.preview` as plain grey text clamped to fit with "…", and a footer with the last edit
  ("1 hour ago") and a chip with the coloured folder icon + folder name (or "Draft"). Starred notes get a square
  corner tab with a filled star. All sizes are container-query units, so the card scales as one drawing.

## Components

- **Buttons**: primary (filled), secondary (raised, with the control edge), quiet and ghost (text, hover tint),
  danger. Heights from the control scale: 36 (`md`, every button in a row), 28 (`compact`); 44 and 36 on touch.
- **Icon buttons**: square controls (`size-control`, 36; `icon-compact` 28), quiet; `aria-label` required;
  tooltips with shortcuts.
- **Segmented control**: sunken pill track, raised thumb that slides (180ms) under the active item. Where it may
  not fit (Tasks' views), whole items wrap to a second row; a label never breaks.
- **Chips/tags**: pills, 24px, soft fills (`*-soft` + `*-ink`).
- **Menus/popovers/palette**: `surfaceRaised`, radius 8, `pop` shadow, 6px inner padding, 32px rows
  with 4px radius, hover `accentSoft`.
- **Dialogs**: radius 22, `pop` shadow, scrim `scrim` with 4px backdrop blur (`dialog.ui-modal`; the command
  palette a lighter one; none in Folevi for Mac, where a sheet doesn't dim the window), a nearly opaque surface,
  and every dialog's buttons in the footer band. A disabled primary button is a sunken fill with faint text.
- **Slider** (`components/ui/Slider.tsx`, `.ui-slider`): a native range input drawn in Folevi's look (sunken 4px
  track filled to the value in `heading`, a raised 16px thumb, the focus ring), never the browser's own.
- **Inputs**: the control height and corner (36, 10), the control edge, value weight 400; focused, a 1.5px ink
  edge and a soft halo.
- **Cards** (documents): `surface`, radius 16, `card` shadow; cover strip uses the page accent; hover
  lifts 1px with a slightly deeper shadow.
- **Sync status pill**: saved = moss dot, saving/syncing = ember pulsing dot, offline = faint dot,
  conflict/error = coral dot. Label always present (never color alone).

## Editor

- Blocks sit on a 24px indent grid. Hover shows a gutter with “+” and a grip (6-dot) in a small raised
  pill at the block's left.
- Callouts: `accentSoft`/tone fills with radius 14 and a subtle inner rim. Quotes: 3px ember bar.
  Code: `codeBg`, radius 12, JetBrains Mono 13.5px. To-dos: 18px rounded-square checks that fill with
  moss and a check mark; checked text muted with a strike.
- Selection: `selection` fill. Links: `accent` with an underline at 30% opacity, full on hover.

## Drag and drop (both clients)

Pointer-driven, not the platform's image-drag:
1. Press on the grip and move 4px → the block (with its nested children) **lifts**: a copy follows the
   pointer, scaled 1.02, rotated −0.6°, `lift` shadow, 96% opacity; the source block fades to 35%.
2. A 3px **ember drop line** with round caps glides (120ms) between blocks; its left edge shows the
   target indentation. Moving the pointer right/left of the block text by 24px increases/decreases the
   nesting (max one deeper than the block above).
3. Near the top/bottom 64px of the scroll area the page auto-scrolls, faster closer to the edge.
4. Release → the block moves (one undo step), the moved block briefly glows (ember-soft, 700ms).
   Escape cancels and the lifted copy returns to its origin.
5. Insert tiles use the same lift, drop line and nesting; releasing outside the page cancels.
6. Keyboard: ⌥⇧↑/↓ move the current block; the grip is also a button that opens block options.
7. Reduce Motion: no tilt/scale/glide; the drop line jumps; the glow is replaced by a static tint.

## Multi-select (lists, both clients)

Folders and notes are picked the way Finder picks files, on a folder's page (its folders and notes are one list,
folders first), the Folders page and every note list (All notes, Drafts, Bookmarks, a tag, Archive, Trash). Rules:
`apps/web/src/lib/app/multiSelect.ts` (web) and `FoleviScreens/Lists/ListSelection.swift` (Mac and iPad), with
tests on both sides.
- **A plain click opens the item, as ever, even while others are selected (web, Mac and iPad alike).** ⌘-click (Ctrl-click on Windows and Linux) adds or removes one item;
  ⇧-click selects the run from the last item clicked; ⌘A selects every item shown (not while typing); Escape, the
  bar's ×, or a click on empty space clears. On the web, dragging from empty space draws a selection rectangle
  (the page scrolls near its edges); a drag that starts on a card moves it, so the two never meet.
- **⌘-click selects, it no longer opens a background tab** in these lists. A middle-click on a folder still opens
  its tab behind the one on screen, and in the sidebar and on Home (no selection there) ⌘-click still does.
- **Look:** a selected note card gets a 2 px `heading` ring offset from the card; a folder card the drop target's
  wash (`glass-active` with a 2 px `heading` inner line); a list row the `glass-active` fill. Cards also get a
  small `heading` check in their top-left corner; rows swap their icon for a check.
- **Floating bar** at the bottom of the content area (`SelectionBar`, a toolbar named "Selected notes", "Selected
  folders" or "Selected items"): "N selected", Select all (while not everything is), the actions, and a × to clear.
  Toasts rise above it.
- **Actions** (the bar and a right-click on a selected item show the same ones; a right-click on an item outside
  the selection acts on that item alone): only those every selected item can take. Notes: Open in new tabs, Move
  to folder, Move or copy to workspace (with another workspace to go to), Bookmark or Remove bookmark, Add tag, Archive or Unarchive, Move to
  Trash (Trash: Restore and Delete permanently). Folders: Open in new tabs, Move to folder, Change color, Delete
  folders (their notes go to Drafts). Folders and notes together: Open in new tabs and Move to folder (no Drafts or
  top level to pick then). Move, Trash and Archive show one toast with Undo for the whole selection.
- **Drag:** dragging any selected item carries the whole selection onto a folder (a card or a sidebar row) with a
  count on the picture ("2 folders and 3 notes"); folders refuse Drafts, and a folder can't go into itself.

## Motion

140–220ms for UI, 320ms page transitions, `cubic-bezier(0.2, 0.7, 0.2, 1)`, no bounce. All motion is
disabled under `prefers-reduced-motion` / Reduce Motion (tokens collapse to 0ms).

## Brand

The mark is two offset leaves forming an F. In product UI it is drawn in `heading` with the middle leaf
in ember. The wordmark sets “Folevi” in Spectral semibold.

## Accessibility

WCAG 2.2 AA: landmarks, labelled controls, visible focus (2px `focus` ring), no information by color
alone, targets ≥ 24×24 (44 on touch), `prefers-contrast: more` swaps hairlines to `lineStrong` and muted
text to `ink`. Axe runs in the e2e suite in both themes.

## Chrome (latest)

- **Tab strip** floats in its own rounded rectangle (8px, hairline, white at 86% so a heading scrolled under it
  doesn't read through; content scrolls behind it). Left to right: Back and Forward, then ‹ (only when the tabs
  overflow), the tabs, then › right after them (the two scroll arrows sit at the tabs' two ends, apart from Back and
  Forward), with 40px edge fades. The tabs are 172–284px (the others shrink evenly to 172, the open one keeps room
  for its whole title up to 284). The whole tab is its link's target; pin and close float over the end of the
  title (it fades out under them on hover) instead of keeping room while hidden, 20px drawn with 24px targets.
  Every view has a tab, Settings and Help too (the Home tab never leads back to them). Then
  **+ New note** at the far right, always there (⌘⌥N), opening a new note in its own tab. The open tab is always
  fully in view, clear of the edge fades: the strip glides to it (jumps with Reduce Motion) whenever it changes,
  tabs close around it, its title grows or the strip's width changes.
- **No view title bar.** A view's name is in its tab (and a visually hidden h1 for screen readers). What
  used to sit in the bar stays only when it's real content, as a plain row with no box: e.g. Tasks'
  "Today · 88 open" + Calendar / Add task, Calendar's month + layout, Templates' New template, a note's
  breadcrumb when its sidebar is hidden, and on phones the drawer toggle and save state. List views have no New note button of their own (Templates keeps "New template"; on a folder's page the top bar's New note makes the note in that folder). Counts ("48 notes",
  "52 folders") sit at the start of the row with Sort and view options, not in the bar.
- **Save state** is a small cloud icon in the sidebar's top bar (logo · save state · notifications ·
  sidebar menu; the same row in the app sidebar and a note's sidebar); on phones it sits in the view bar.
- **Notes**: no header bar; comments, share and the page's "…" menu live in the bottom dock after the four
  tools (divider between). The note's backdrop panel has no outline or shadow.
- **Appearance**: Light / Dark / Match system are in Settings > Appearance and the ⌘K palette (the account menu
  keeps to places and account actions). Theme cards: a hover tint; the chosen one a 2px heading ring and a check.

- **Note themes**: images in `packages/design-tokens/covers/source/` (`NN-name.jpg` → style `art-NN`, named
  from the file). `scripts/covers.mjs` writes to `apps/web/public/covers/` `art-NN.webp` (3200 px, Retina/2×) and
  `art-NN-1x.webp` (1600 px), picked per screen by CSS `image-set()` for the cover and page background, and
  a 640 px `art-NN-thumb.webp` (picker tiles, note-card spines). Sources are kept at 3200 px, and picks every style colour from the image with the
  same engine as uploads (`covers.json`). There are 40 (`art-01`…`art-40`); should fewer exist, higher ids wrap
  onto the ones there are. Every new note starts **Plain**; its owner picks a theme later in Style. **Blur background** (a switch under Note Theme, `style.blur`) draws the page background blurred behind the note, which stays sharp. The title sits on the cover over a soft shade: white on covers that read deep, the style's
  dark ink on ones that read light.
- **Style colours everywhere in the note**: every note theme (built-in or your image) gives, besides the
  page and text, an **accent** and **five text colours + four highlights** (`palette.ts`: the style's own
  distinct colours first (key colour first, hues ≥ 40° apart), then harmonies of the key hue; each text
  colour ≥ 4.8:1 on the page and on its own highlight, both themes). While Document color is on Auto the
  page carries them (`data-palette`, `--pal-*`): bullets, checkboxes, quote bars, links, underlines, inline
  code and code-block tint, and plain/"note"/"info" callouts use them (success/warning/danger keep their
  meaning colours). Format → Text color and Highlight show the style's colours with their names ("Teal"),
  **Default** selected by default. The block Color picker is gone. Built-in styles carry these precomputed
  in `covers.json`; images save them with the file (`files.palette`).
- **Up**: the tab bar starts with an Up button (then a divider): nested page → parent, note → its folder
  (or Drafts / Templates), folder → Folders, tag → Tags, other views → Home; disabled on Home.
- **Your own image**: "Upload your own image…" under the style grid makes any PNG, JPEG, WebP or GIF (up to
  20 MB) the note's style: its cover and page background. Best at **2400 × 1500 px** (16:10, landscape;
  1600 × 1000 at least), with the subject near the middle: the cover shows a wide strip of it and the
  background fills the window. It's stored with the note (`cover: { kind: "image", value: <file id> }`,
  checked server-side to be an image in the same workspace) and served through signed file URLs. Auto page
  and text colours are **picked from the image** (`apps/web/src/lib/palette.ts`): it's sampled small and
  clustered in OKLab; the key colour balances area against colourfulness (skipping near-black/white); the
  page (very light, tinted) and text (dark, coloured) are built in OKLCH from its hue and pushed to a ≥ 10:1
  contrast, with dark-theme pairs. The colours are saved with the file (`files.palette`, hex only, editors
  only). The title is white over a dark shade when the band behind it reads deep, or the ink colour over a
  light shade when it reads light.
- **Auto colours**: Document color and Text color default to **Auto**, taken from the note theme: a very
  light page and a dark, high-contrast text in the style's hue (dark theme: a deep page and light text in
  the same hue). With a cover, the note title sits on the cover in white. Each style's pair is precomputed in `covers.json` (`paper`, `ink`, `paperDark`,
  `inkDark`) and applied by `sheetProps()` (`data-sheet="art"`, `data-text="art"`). Picking a colour by hand
  overrides Auto.
- **Style panel**: a live preview, then **Note Theme**, one row named after the theme ("Plain" when none)
  that opens Plain + the grid of 40. Then Color (Document color and Text color, both Auto by
  default; no accent picker), Separator style, Font, and Wide page (on by default). No style gallery.

## AI assistant (Google Gemini)

- **Where**: *Ask AI* (⌘J, sidebar button under search, command palette "Ask AI: …") is a chat over your
  notes, each answer citing the notes it used (chips that open them); follow-ups keep context. In a note,
  the dock's **AI** panel: *Write* (a prompt; uses the note and any selected text), *Ask* (about this note
  and your other notes), and one-click actions (Summarize, Continue writing, Action items, Outline,
  Brainstorm ideas, Suggest a title). Selecting text → formatting toolbar → **Ask AI** → Improve writing, Fix
  spelling & grammar, Shorter, Longer, Simplify, Professional, Casual, Translate (language picker), Explain,
  Summarize. Slash menu: "Ask AI to write…". Results show in a card: Replace selection / Insert below /
  Insert into note / Use as title, Copy, Try again, Discard. AI Markdown goes in as real blocks (headings,
  lists, to-dos). A replaced selection that changed meanwhile is never overwritten (inserted below instead).
- **Inline AI** (`components/ai/InlineAi.tsx`), the main way to use AI while writing: a composer that opens
  right under the text it's about. Opened by **⌘J** in a note (with or without a selection; the app-wide ⌘J
  opens Ask AI), the **"/" AI commands** (Ask AI…, AI · Continue writing / Summarize note / Find action items /
  Make an outline / Brainstorm ideas; the last five run at once), the **selection toolbar's Ask AI**, and
  the **block menu's Ask AI…** (acts on the whole block/blocks). Type an instruction or pick a suggestion
  (edit suggestions for a selection, write suggestions at the cursor; Translate opens a language list). The
  result shows in place with **Replace** / **Insert below** (or **Insert**), **Try again**, quick refinements
  (Shorter, Longer, Simpler, More formal, More casual) or any typed change (task `refine`), and Discard.
  ⏎ accepts, Esc discards. After inserting, the cursor sits after the new text (nothing left selected). The
  empty-line hint mentions ⌘J while AI is on.
- **Elsewhere**: an untitled note with writing shows **Suggest a title** under the title. Home has **Catch me
  up** (`ai.brief`: this week's readable notes + open tasks → "This week" / "Up next", citing notes; on
  request only, kept for the browser session). A folder's "…" menu has **Ask AI about this folder…** (Ask AI
  scoped to that folder's notes, with folder suggestions; "Search all notes instead" widens it). The dock
  panel's results get the same quick refinements.
- **Streaming**: replies appear word by word everywhere (inline composer, AI panel, Ask AI, Catch me up).
  The client opens a stream (`ai.startStream` → an `aiStreams` row) and passes its id to the action; the
  action streams from Gemini (`streamGenerateContent`, SSE, `\r\n`-separated) and writes the text so far
  into the row every ~90 ms; the client subscribes (`ai.stream`) and a typewriter reveals it a few words per
  frame (instantly under reduced motion), finishing the reveal before the result card appears. **Stop**
  (`ai.cancelStream`) makes the action stop and keep what it had. Rows hold only the AI's reply (never the
  prompt or notes), are readable only by their owner, claimed once, deleted 5 minutes after finishing, and
  swept hourly. Gemini 3 models run with `thinkingLevel: "low"` (first words ~1.5 s instead of ~4 s).
- **On/off**: Settings → Account → **AI assistant** (a switch; on unless turned off, stored as
  `profiles.aiEnabled`). Off hides every AI entry point (sidebar, ⌘J, command palette, dock, selection
  toolbar, slash menu) and the server refuses AI requests (`ai.begin`), so nothing is sent to Google.
- **Backend** (`convex/ai.ts`): actions `ai.ask` and `ai.write`, calling Gemini's REST API server-side
  (`GEMINI_API_KEY` on the Convex deployment; models `GEMINI_MODEL`, default `gemini-3.8-flash`, and
  `GEMINI_FAST_MODEL`, default `gemini-flash-lite-latest`, used for search terms and as the fallback when the
  main model is busy). Retrieval: the fast model turns the question into keyword queries → the workspace
  full-text index → only notes the person can read (`documentAccess`), up to 8 (the open note first, in
  full as Markdown). Budget: AI credits (`docs/BILLING.md`), plus the hourly abuse rule `ai`, 150 requests/hour per
  person per scope (`aiHigh`, 300, on Pro AI). Prompts, note text and answers are never logged or stored
  (only event, model, status and token counts). Tests: `tests/convex/ai.test.ts` (no key → clean error;
  access control); `apps/web/e2e/ai.spec.ts` calls Gemini for real, so it runs only with `E2E_AI=1`.

## Plans and billing

The rules, prices, AI credits and Polar setup are in `docs/BILLING.md`; this is how they show up.

- **Plans** (`convex/lib/plans.ts`, the one catalog; the web re-exports it from `@/lib/plans`): Free, Core,
  Pro and Pro AI, the same for Personal and for Team (Team priced per member seat). Plan order is always
  Free, Core, Pro, Pro AI. Core is presented as the plan without AI, plainly and positively ("No AI. Your
  notes stay yours: nothing is sent to an AI model."). Pro AI is marketed as "Unlimited AI, fair use (550
  credits a month)". New accounts get a 7-day Pro AI trial with 100 AI credits, no card.
- **Entitlements** (`convex/lib/entitlements.ts`, `convex/lib/credits.ts`): resolved per scope on the
  server; code checks capabilities (`ai`, `monthlyCredits`, `storageBytes`, `storageRule`, `devices`,
  `paid`), never plan names.
- **AI entry points** (Ask AI, Catch me up, title AI, selection and inline AI, the AI page tool and panel,
  flowchart AI) all go through `useAiAccess` / `useAiEnabled` and disappear in a Core scope; the AI
  setting shows "Not included in Core". The server refuses anyway. The AI panels show a small credits
  line when fewer than 20% of the month's credits are left ("12 AI credits left. Resets October 1.") with
  Buy more (Pro, Pro AI) or Upgrade (Free); when a request is refused with `out_of_credits`, the panel
  shows the server's message and the same button.
- **Settings → Plan & billing** (Personal) and **Settings → Workspace billing** (billing managers): the
  plan and status, storage with its rule (the free pool, or your own quota), AI credits left with the
  reset date and purchased credits, Upgrade / Change plan / Buy credits / Manage billing, and history.
- **Devices** (per account, from the Personal plan): Free allows 2 at a time; every other plan and the
  trial are unlimited. Over the limit, the newest devices wait on the device-limit screen.
- **Payments**: Polar Checkout, customer portal and webhook (`/webhooks/polar`). Without Polar settings,
  non-production deployments offer **test purchases** (plans and credit packs; marked "Test",
  excluded from revenue by default); production refuses them.
- **Marketing**: `/pricing` has the four plans with Personal / Team and Monthly / Yearly toggles
  (`PlanPicker`), the credit packs, "What's an AI credit?" and the FAQ; the home pricing section uses the
  same picker. Availability reads "On the web · Mac app coming soon" (`AVAILABILITY`).
