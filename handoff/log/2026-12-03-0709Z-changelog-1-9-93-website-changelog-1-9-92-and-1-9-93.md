# Website changelog: 1.9.92 and 1.9.93

- Date: 2026-12-03
- Area: web
- Branch: claude/changelog-1.9.93

The owner asked for the two missing entries on folevi.com/changelog (`content/changelog.ts`), after the PR manager noted
them. 1.9.92 ("Find your server at home"): On this network on the own-server sign-in (PR 251), the sidebar scrolling over
folders and Move to the top level staying in view (PR 254, web and Mac), the designed Mac installer window (PR 253).
1.9.93 ("A tidier iPad"): the iPad cleanup (PR 258). Dates: 1.9.92 from its release handoff (2026-12-02 UTC), 1.9.93
today. `test/changelog-page.test.ts` expects 1.9.93 as the newest.

Checked: tsc, eslint, the changelog, version, platform-copy and server-manifest tests. The full web suite had timing
tests fail (`spellcheck-scan`, `editor-ios-return`, `ai-polish`) with the Mac's load average over 300; they don't touch
the changelog and should pass in CI.
