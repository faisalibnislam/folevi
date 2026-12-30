# Website: brand guidelines page at /brand

- Date: 2026-12-30 02:50 UTC
- Area: web
- Branch: claude/brand-guidelines

New page `/brand` (`apps/web/src/app/(marketing)/brand`, parts in `components/marketing/brand/`): overview, voice, logo,
motion, colors, typography, visual language, goods, social and ads, and screens in use, with a sticky section list (a menu on phones) and links
such as `/brand#logo`. Owner's direction on 2026-12-30: few words, everything visual, animated and interactive, every
animation loops by itself, coded HTML in place of screenshots, highly optimized for phones.

- Values come from `@folevi/design-tokens`. The logo and Foli AI mark move with the app's own `FoleviLoader` and
  `AiMark`; `OpeningLogo.tsx` puts the writing F inside the logo and then reveals the name (made for this page).
- `useAutoplay.ts`: every loop runs only while on screen, has a Pause button and waits for Play with reduced motion.
- `Screens.tsx`: the home page, the app (light and dark), a note and the share image in HTML, matched by eye
  against captures. `LazyScreen.tsx` fetches them near the viewport. They don't follow the app by themselves.
- Heavy pictures are drawn only near the viewport by `useNear.ts`. Don't use `content-visibility: auto` on this page: with
  the logo's SVG animation it crashed the tab in Chrome 156 (the older test Chromium didn't show it).
- `OverviewLab.tsx` ("How it fits together"): one note on every device; a ticked task travels to the hub and on to the others.
  Two fixed-size stages (wide, and tall for phones) scaled to their width; pressing a device ticks a task there.
- Phones: rows to swipe (`Rail.tsx`), wide screens keep a readable size and pan, artwork by width (`art.ts`).
- `Goods.tsx` and `Social.tsx` (owner's requests, 2026-12-30): stationery, merchandise, social posts and ads. The photographs
  are of blank things, generated with ChatGPT (`public/brand/guide/`, two sizes each); `Scene.tsx` lays the real logo, artwork
  and live layouts on them in perspective, by corner points measured on each photo. A new photo needs new corners.
  They are ideas, not products or running campaigns.
  The goods were reshot the same day as clean studio shots (owner: "clean studio shots", "no animation"): card, shirt, mug and
  notebook come from Gemini, the others are the ChatGPT objects cut out onto the same gray (#E3E3E5). Nothing in the goods
  grid moves; the print and artwork switches stay. Files here are cached for a week, so a replaced photo needs a new name
  (the studio set is `studio-*`), or visitors see the old photo under the new print positions.
- `next.config.ts`: the week-long cache rule for `/brand/*` files needs a file name (`:file+`), so it doesn't also
  cache the page `/brand`. `test/radius.test.ts`: `Screens.tsx` may use the iPhone corners.
- The page uses two icons the web code had not used before, so `Icons.swift` and `WebIcons.kt` are regenerated.
- `/brand` is in the sitemap (`MARKETING_ROUTES`) and in `e2e/seo.spec.ts`. It isn't linked from the menu or footer.

Checked with Playwright: every jump link, deep links, refresh, Back and Forward, phone menu, every loop and its Pause,
copy buttons, sliders, reduced motion, axe on desktop and phone, layout shift. On an emulated phone (4x slower CPU) the
first load is about 700 KB, 114 KB of it images. `e2e/seo.spec.ts` itself was not run, and no real phone was used.

Left:
- `FoleviLoader.tsx` (the app's loading screen) shows the round tips of strokes 2 and 3 before the pen reaches them:
  its dash repeats at the path's end. `/brand` corrects it with `stroke-dasharray: 1 2`; the app still has it.
- Owner to decide on logo rules that don't exist yet (clear space, smallest size, downloads).
