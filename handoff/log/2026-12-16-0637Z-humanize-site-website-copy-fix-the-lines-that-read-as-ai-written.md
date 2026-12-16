# Website copy: fix the lines that read as AI-written

- Date: 2026-12-16 06:37 UTC
- Area: web
- Branch: claude/humanize-site

A line-by-line pass over the marketing pages (not the Help Center, blog, legal pages or changelog) for lines that read as machine-written. The site already had a humanizer pass on 2026-11-18, so most lines stayed. 13 strings changed in 10 files: the home page meta description, the home "Get the apps" lead, the Apps page lead, the Pricing header and Folevi Cloud lead, the Mac page meta description and header lead, a Security section title, the Downloads lead, the Compare lead, two lines in content/features.tsx (the free-apps plan line and the slides intro), and "just" in the hero note. Most were clipped "..., no account." or "No account." fragments turned into plain sentences. Every fact, price and plan name is unchanged.

Checked from apps/web: `npx tsc --noEmit -p .` clean, eslint clean on the changed files, and the full `npx vitest run` (2572 passed, 1 skipped; a first run under load had 6 timeouts in unrelated tests that passed on the rerun). No test asserted the old text. No em or en dashes were added.

Left alone on purpose: the "Free forever. No account." stickers (they mirror the in-app mode choice), the status page's bold status names (a glossary of UI states), mock UI text inside pictures, and headline slogans like "Your secrets, locked tight." Open question for the owner: two Compare "Pick Folevi if" lines (Apple Notes and Evernote) still offer hosting your notes yourself, while Folevi Server is paused.
