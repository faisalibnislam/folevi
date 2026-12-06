# Website: On this network is back on the own-server sign-in pictures and text

- Date: 2026-12-03
- Area: web
- Branch: claude/site-nearby-servers

PR 250 took "On this network" off the website because the apps didn't have it yet. PR 251 added it (the Mac, iPhone
and iPad apps list the Folevi servers they find at home, above the Server address field; the browser can't look, so
the web sign-in never shows it), and 1.9.92 shipped it. The owner asked to put it back.

- `features/WritingPictures.tsx` `OwnServerPicture` (Features, Home highlights, the Linux post): an On this network
  row (Home NAS, home-nas.local:8460, the server's default port) above Server address, as the app draws it.
- `help/figures.tsx` `ServerSignInMock` (Help Center, Synology post) and `security/pictures.tsx`
  `OwnServerFormPicture`: the same row.
- `blog/server.tsx` (both posts) and `help/articles/server.tsx`: one sentence each, saying the list is in the Mac,
  iPhone and iPad apps, at home. The article's description and keywords mention it.

Checked: tsc, eslint, all 2550 web unit tests; in the browser, the Linux post's picture and the Help Center drawing;
the text audit (clipped, truncated or clamped text) on Home, Features, Security, the blog, both server posts and the
Help Center article at 1440 and 390 px finds nothing.
