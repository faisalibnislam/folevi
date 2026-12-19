# Help Center and blog copy: fix the lines that read as AI-written

- Date: 2026-12-16 06:36 UTC
- Area: web
- Branch: claude/humanize-help

Part of the 2026-12-16 copy pass (owner: make the site sound less like AI). This branch covers the Help Center and the blog only. Fifteen strings changed across nine files: staged openers ("Here’s each one", "Here is exactly"), clipped "X, no Y" endings ("Free, no account.", "no account needed", "no card"), fragment closers ("No key, no credits, and the note never leaves.", "On Core, no.", "It’s free forever."), and the two "Still stuck?" / "Still locked out?" lines in the troubleshooting articles. Steps, menu names, shortcuts, setting names, facts and dates are unchanged. The first blog posts live in components/marketing/content/blog.tsx, so three lines there changed too.

Checked: tsc --noEmit, eslint on the changed files, full vitest (2570 passed; the failures were timing tests in spellcheck-scan, convert-incremental, device-usage and editor-ios-return, which don't touch these files and pass or fail by machine load), and no em or en dashes added.

Left alone on purpose: help/articles/server.tsx (paused Folevi Server); the per-article "Still stuck? Contact support" footer in help-center/[slug]/page.tsx (a standard support link); the blog posts' links to /server and the Folevi Server blog posts, which describe a paused product but contain no AI tells. Whether those posts should say Coming soon is an owner call.
